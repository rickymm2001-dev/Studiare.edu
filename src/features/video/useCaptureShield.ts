// Escudo contra capturas del reproductor (17 de diciembre de 2026, pedido de Ricardo). Escucha el teclado de toda la
// ventana y, cuando el alumno aprieta un atajo de captura o de grabación (src/engines/captureShortcut.ts), avisa a
// quien lo usa para que pause el video y devuelve true para que tape el reproductor con una capa negra. La capa se
// queda mientras el atajo sigue apretado y unos segundos más, y luego se quita sola. El video no se reanuda solo.
//
// Impr Pant, Ctrl+Shift+S y Win+G son atajos completos. Tapan y pausan de inmediato.
// Meta con Shift (y Meta con Alt en Windows) queda en duda, porque el sistema se queda con la tercera tecla de una
// captura y la página no la ve, pero las mismas dos teclas sirven para rehacer o seleccionar texto al tomar apuntes
// - Fuera de un campo de texto la capa sale de inmediato y la pausa espera SHIELD_CONFIRM_MS
// - Dentro de un campo de texto no hay reloj. Ni la capa ni la pausa salen mientras las dos teclas sigan apretadas,
//   porque al tomar apuntes cualquiera tarda más que eso entre los modificadores y la flecha o la Z
// - Si llega una tercera tecla que no es de captura (Z, T, una flecha) o un clic, no era una captura. La capa se
//   quita, no se pide pausa y ese par de teclas deja de contar hasta que se suelta
// - Si se sueltan las teclas sin que haya llegado una tercera, se da por captura
// - Si la ventana pierde el foco sin tercera tecla, se tapa y se espera SHIELD_BLUR_CHECK_MS. Si la pestaña quedó
//   escondida fue un atajo del navegador (reabrir o cambiar de pestaña), no una captura, y no se pausa. Una pestaña
//   escondida tampoco sale en una captura. Si sigue a la vista, se da por captura
//
// Si la ventana pierde el foco justo después del atajo (la herramienta de recorte de Windows se queda con el foco
// mientras el alumno elige el área), la capa sigue hasta que la ventana lo recupera, más los mismos segundos. Una
// tecla o un clic que llegan a la página también cuentan como que volvió, por si el aviso de foco no llega. Una
// pérdida de foco sin atajo antes no tapa nada. Cambiar de ventana para tomar apuntes sigue funcionando.
//
// Límites reales. Sube el costo de la captura casual, no la impide
// - Solo ve las teclas que llegan a la página. Con el marco de YouTube llegan siempre, porque ese marco no recibe
//   el mouse ni el foco. Con el marco de Bunny, si el alumno hace clic dentro del video, el marco se queda con el
//   foco y la página deja de ver el teclado hasta que hace clic fuera. No se le quita el foco al marco a la fuerza
//   porque eso deja sin teclado los controles de Bunny (avance, volumen, subtítulos) a quien no usa mouse
// - No ve las capturas hechas con el mouse (el botón de la herramienta de recorte, el menú del navegador), las
//   extensiones, los programas de grabación, los atajos que el alumno cambió, ni los botones de un teléfono o tableta
// - En Mac, Cmd+Shift+4 deja elegir el área sin quitarle el foco a la ventana. Si el alumno espera a que la capa se
//   quite y entonces elige el área, captura el cuadro en pausa, con su correo en la marca de agua
// - Quien aprieta primero una tecla que cancela y, sin soltar, la de captura, se salta el escudo
// - Siguen tapando sin ser captura los atajos en los que el sistema también se queda con la tercera tecla (en Mac
//   Cmd+Shift+Tab para cambiar de programa hacia atrás) y, fuera de un campo de texto, quien tarda más de
//   SHIELD_CONFIRM_MS en apretar la tercera
import { useEffect, useRef, useState } from 'react';
import { captureShortcut, type KeyStroke } from '@/engines/captureShortcut';

/** Cuánto se queda la capa después de soltar el atajo, o después de que la ventana recupera el foco */
export const SHIELD_HOLD_MS = 4000;
/** Una pérdida de foco dentro de este tiempo después de un atajo se toma como la herramienta de captura */
export const SHIELD_BLUR_WINDOW_MS = 1500;
/** Cuánto se espera la tercera tecla antes de dar por captura un Meta con Shift y pedir la pausa */
export const SHIELD_CONFIRM_MS = 250;
/** Cuánto se espera, tras perder el foco con el par en duda, para ver si la pestaña quedó escondida */
export const SHIELD_BLUR_CHECK_MS = 150;

/**
 * En qué va el par de modificadores de captura
 * - none       no van apretados
 * - tentative  apretados, esperando a ver si llega una tercera tecla
 * - assumed    apretados, pasó la espera sin tercera tecla. Se dio por captura
 * - seen       un atajo completo va apretado
 * - dismissed  apretados, pero llegó una tercera tecla que no es de captura. No cuentan hasta que se suelten
 */
type Hold = 'none' | 'tentative' | 'assumed' | 'seen' | 'dismissed';

/** Mac, iPhone o iPad. El iPad se presenta como Mac */
function isApplePlatform(): boolean {
  return /Macintosh|Mac OS X|iPhone|iPad|iPod/.test(navigator.userAgent);
}

/** Un campo donde se escribe o se elige. Ahí Meta con Shift es casi siempre rehacer o seleccionar texto */
function isEditable(node: EventTarget | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  if (
    node instanceof HTMLInputElement ||
    node instanceof HTMLTextAreaElement ||
    node instanceof HTMLSelectElement
  )
    return true;
  return node.closest('[contenteditable]:not([contenteditable="false"])') !== null;
}

/**
 * Vigila los atajos de captura mientras el componente está montado. Llama a onCapture en cada captura (para pausar
 * el video) y devuelve si el reproductor debe ir tapado. Solo escucha. No detiene ni cancela ninguna tecla
 */
export function useCaptureShield(onCapture: () => void): boolean {
  const [shielded, setShielded] = useState(false);
  const onCaptureRef = useRef(onCapture);
  useEffect(() => {
    onCaptureRef.current = onCapture;
  }, [onCapture]);

  useEffect(() => {
    const apple = isApplePlatform();
    let releaseTimer: ReturnType<typeof setTimeout> | null = null;
    let confirmTimer: ReturnType<typeof setTimeout> | null = null;
    let blurTimer: ReturnType<typeof setTimeout> | null = null;
    // Si la ventana tiene el foco, según sus propios avisos
    let focused = true;
    let lastCaptureAt = Number.NEGATIVE_INFINITY;
    let hold: Hold = 'none';
    // Lo mismo que shielded, para leerlo aquí sin esperar al render
    let covered = false;
    // La capa ya estaba puesta, por una captura anterior, cuando empezó el par en duda
    let coveredBefore = false;
    // La ventana perdió el foco justo después de una captura. La capa espera a que vuelva
    let away = false;

    const show = () => {
      covered = true;
      setShielded(true);
    };
    const hide = () => {
      covered = false;
      setShielded(false);
    };
    const stopRelease = () => {
      if (releaseTimer !== null) {
        clearTimeout(releaseTimer);
        releaseTimer = null;
      }
    };
    const stopConfirm = () => {
      if (confirmTimer !== null) {
        clearTimeout(confirmTimer);
        confirmTimer = null;
      }
    };
    const stopBlurCheck = () => {
      if (blurTimer !== null) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
    };
    /** Empieza la cuenta para quitar la capa */
    const startRelease = () => {
      stopRelease();
      releaseTimer = setTimeout(() => {
        releaseTimer = null;
        hide();
      }, SHIELD_HOLD_MS);
    };
    /** La ventana se fue tras una captura. La capa espera a que vuelva */
    const waitAway = () => {
      away = true;
      stopRelease();
    };
    /** Llegó una tecla o un clic, así que la ventana tiene el foco aunque no haya avisado */
    const backFromAway = () => {
      if (!away) return;
      away = false;
      startRelease();
    };
    /** Se da por captura. Tapa y pide la pausa */
    const capture = (repeated = false) => {
      lastCaptureAt = Date.now();
      stopConfirm();
      show();
      // Una tecla que se queda apretada repite su aviso muchas veces por segundo. Con pedir la pausa una vez basta
      if (!repeated) onCaptureRef.current();
    };
    /** Meta con Shift recién apretados. Queda en duda hasta ver si llega una tercera tecla */
    const startTentative = (editable: boolean) => {
      hold = 'tentative';
      coveredBefore = covered;
      stopRelease();
      // Al escribir no hay capa ni reloj. Decide la tercera tecla, soltar o perder el foco
      if (editable) return;
      show();
      confirmTimer = setTimeout(() => {
        confirmTimer = null;
        hold = 'assumed';
        capture();
      }, SHIELD_CONFIRM_MS);
    };
    /** Llegó una tercera tecla que no es de captura. No era una captura */
    const dismiss = () => {
      stopConfirm();
      hold = 'dismissed';
      // Una captura anterior sigue contando su tiempo. Si no había, la capa se quita ya
      if (coveredBefore) startRelease();
      else hide();
    };
    /** Los modificadores ya no van apretados */
    const letGo = () => {
      const before = hold;
      hold = 'none';
      if (before === 'tentative') {
        // Se soltaron antes de la espera y no llegó tercera tecla. El sistema se la quedó
        capture();
        startRelease();
      } else if (before === 'assumed' || before === 'seen') {
        startRelease();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      // El autorrelleno del navegador y algunos gestores de contraseñas mandan avisos de teclado sin tecla
      if (typeof event.key !== 'string') return;
      backFromAway();
      const signal = captureShortcut(event, { apple });
      if (signal === null) {
        letGo();
      } else if (signal === 'key') {
        capture(event.repeat);
        if (hold !== 'seen') {
          hold = 'none';
          startRelease();
        }
      } else if (signal === 'chord') {
        hold = 'seen';
        stopRelease();
        capture(event.repeat);
      } else if (signal === 'pending') {
        if (hold === 'none') {
          startTentative(isEditable(event.target) || isEditable(document.activeElement));
        }
      } else if (event.type === 'keydown') {
        // cancel. Un atajo completo que ya se vio no se cancela
        if (hold === 'tentative' || hold === 'assumed') dismiss();
        else if (hold === 'none') hold = 'dismissed';
      }
    };
    // Red de seguridad. Si el sistema se quedó con la tecla que se soltó, el siguiente clic sin el atajo apretado
    // quita la espera, para que la capa nunca se quede puesta
    const onPointerDown = (event: PointerEvent) => {
      backFromAway();
      const stroke: KeyStroke = {
        key: '',
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
      };
      const signal = captureShortcut(stroke, { apple });
      if (signal === null) letGo();
      // Un clic con el par apretado llegó a la página (abrir un enlace en otra pestaña). No era una captura
      // Solo mientras sigue en duda. Si ya se dio por captura, un clic con el par apretado no la deshace
      else if (signal === 'pending' && hold === 'tentative') dismiss();
    };
    const onBlur = () => {
      focused = false;
      const before = hold;
      // Las teclas que se suelten con la ventana sin foco ya no llegan
      hold = 'none';
      stopConfirm();
      if (before === 'tentative') {
        // Foco perdido con el par en duda y sin tercera tecla. Se tapa ya y se decide en un momento. Si la pestaña
        // quedó escondida fue un atajo del navegador. Si sigue a la vista, es la herramienta de captura
        const wasCovered = coveredBefore;
        show();
        stopRelease();
        stopBlurCheck();
        blurTimer = setTimeout(() => {
          blurTimer = null;
          if (document.visibilityState === 'hidden') {
            if (wasCovered) startRelease();
            else hide();
            return;
          }
          capture();
          if (focused) startRelease();
          else waitAway();
        }, SHIELD_BLUR_CHECK_MS);
        return;
      }
      if (!covered) return;
      const held = before === 'assumed' || before === 'seen';
      if (!held && Date.now() - lastCaptureAt > SHIELD_BLUR_WINDOW_MS) return;
      waitAway();
    };
    const onFocus = () => {
      focused = true;
      backFromAway();
    };

    // En fase de captura, para verlas antes que cualquier otro manejador de la página. Impr Pant en Windows a veces
    // solo manda keyup, por eso se escuchan las dos
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      stopRelease();
      stopConfirm();
      stopBlurCheck();
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  return shielded;
}
