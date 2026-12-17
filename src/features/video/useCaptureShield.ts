// Escudo contra capturas del reproductor (17 de diciembre de 2026, pedido de Ricardo). Escucha el teclado de toda la
// ventana y, cuando el alumno aprieta un atajo de captura o de grabación (src/engines/captureShortcut.ts), avisa a
// quien lo usa para que pause el video y devuelve true para que tape el reproductor con una capa negra. La capa se
// queda mientras el atajo sigue apretado y unos segundos más, y luego se quita sola. El video no se reanuda solo.
//
// Si la ventana pierde el foco justo después del atajo (la herramienta de recorte de Windows se queda con el foco
// mientras el alumno elige el área), la capa sigue hasta que la ventana lo recupera, más los mismos segundos. Una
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
import { useEffect, useRef, useState } from 'react';
import { captureShortcut, type KeyStroke } from '@/engines/captureShortcut';

/** Cuánto se queda la capa después de soltar el atajo, o después de que la ventana recupera el foco */
export const SHIELD_HOLD_MS = 4000;
/** Una pérdida de foco dentro de este tiempo después de un atajo se toma como la herramienta de captura */
export const SHIELD_BLUR_WINDOW_MS = 1500;

/** Mac, iPhone o iPad. El iPad se presenta como Mac */
function isApplePlatform(): boolean {
  return /Macintosh|Mac OS X|iPhone|iPad|iPod/.test(navigator.userAgent);
}

/**
 * Vigila los atajos de captura mientras el componente está montado. Llama a onCapture en cada atajo (para pausar el
 * video) y devuelve si el reproductor debe ir tapado. Solo escucha. No detiene ni cancela ninguna tecla
 */
export function useCaptureShield(onCapture: () => void): boolean {
  const [shielded, setShielded] = useState(false);
  const onCaptureRef = useRef(onCapture);
  useEffect(() => {
    onCaptureRef.current = onCapture;
  }, [onCapture]);

  useEffect(() => {
    const apple = isApplePlatform();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastShortcutAt = Number.NEGATIVE_INFINITY;
    // El atajo sigue apretado. La capa no empieza a contar hasta que se suelta
    let chordHeld = false;
    // La ventana perdió el foco justo después de un atajo. La capa espera a que vuelva
    let away = false;

    const stopTimer = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };
    /** Empieza la cuenta para quitar la capa */
    const startRelease = () => {
      stopTimer();
      timer = setTimeout(() => {
        timer = null;
        setShielded(false);
      }, SHIELD_HOLD_MS);
    };
    const cover = (held: boolean, repeated: boolean) => {
      lastShortcutAt = Date.now();
      chordHeld = held;
      setShielded(true);
      // Una tecla que se queda apretada repite su aviso muchas veces por segundo. Con pedir la pausa una vez basta
      if (!repeated) onCaptureRef.current();
      if (held) stopTimer();
      else startRelease();
    };
    /** El atajo ya no va apretado. Si la capa lo estaba esperando, empieza la cuenta */
    const letGo = () => {
      if (!chordHeld) return;
      chordHeld = false;
      startRelease();
    };
    const onKey = (event: KeyboardEvent) => {
      const signal = captureShortcut(event, { apple });
      if (signal === 'chord') cover(true, event.repeat);
      else if (signal === 'key') cover(false, event.repeat);
      else letGo();
    };
    // Red de seguridad. Si el sistema se quedó con la tecla que se soltó, el siguiente clic sin el atajo apretado
    // quita la espera, para que la capa nunca se quede puesta
    const onPointerDown = (event: PointerEvent) => {
      const stroke: KeyStroke = {
        key: '',
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
      };
      if (captureShortcut(stroke, { apple }) === null) letGo();
    };
    const onBlur = () => {
      if (!chordHeld && Date.now() - lastShortcutAt > SHIELD_BLUR_WINDOW_MS) return;
      // Las teclas que se suelten con la ventana sin foco ya no llegan
      chordHeld = false;
      away = true;
      stopTimer();
    };
    const onFocus = () => {
      if (!away) return;
      away = false;
      startRelease();
    };

    // En fase de captura, para verlas antes que cualquier otro manejador de la página. Impr Pant en Windows a veces
    // solo manda keyup, por eso se escuchan las dos
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      stopTimer();
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  return shielded;
}
