// Si la persona ya empezó a usar la pantalla abierta. Cuenta desde que llega a la dirección y vuelve a cero al cambiar de
// pantalla. Usarla es escribir, elegir o tocar un campo, un botón o una opción, también en un diálogo de la pantalla, que
// vive fuera del contenido. Leer o desplazarse no cuenta, tampoco con el dedo o con el teclado. El marco lo usa para no
// volver a montar la pantalla cuando llega la primera copia de banderas del servidor, que borraría lo que ya se escribió
// o eligió en un formulario (nuevo-banderas-primera-visita).
// Usar la pantalla no vuelve a pintar nada. El uso se guarda fuera de React y el marco lo lee cuando se pinta por otra
// razón, que es cuando decide (llega la copia o cambia la pantalla). Pintar por el uso mismo se colaba entre los pasos del
// evento. Desde la captura de document se pintaba antes de que React atendiera el evento, el campo controlado volvía al
// valor de antes y React ya no veía el cambio, así que lo primero que se escribía sin tocar antes el campo (el
// autollenado, el código que propone el teléfono, el del segundo factor dentro de la compuerta de acceso) se perdía. Y
// pintar un momento después se metía entre la flecha y el paso de Radix que elige la opción del grupo
import { useLayoutEffect, useState, useSyncExternalStore } from 'react';

/** Los controles de una pantalla. Los botones cubren también las opciones de Radix y los segmentos */
const CONTROL_SELECTOR = [
  'input',
  'textarea',
  'select',
  'button',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="slider"]',
  '[role="combobox"]',
  '[role="option"]',
  '[role="textbox"]',
].join(', ');

/** Tocar o dar clic, teclear y escribir. El de escribir alcanza también lo que se pega con el mouse o llena el navegador */
const USE_EVENTS = ['pointerdown', 'click', 'keydown', 'input'] as const;

/** Teclas que solo mueven el foco o acompañan a otra. Las flechas sí cuentan, porque cambian la opción de un grupo */
const FOCUS_KEYS = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta']);

/** Lo que no es usar aunque caiga en un control. Desplazarse con el dedo o la pluma empieza sobre lo que haya debajo,
 * un botón o una pestaña, y el navegador lo cancela después. Un toque de verdad termina en clic y cuenta ahí, porque
 * desplazarse nunca da clic. Con el teclado, pasar de un control a otro tampoco es usarlo */
function isPassing(event: Event): boolean {
  if (event.type === 'pointerdown') {
    const { pointerType } = event as PointerEvent;
    return pointerType === 'touch' || pointerType === 'pen';
  }
  return event.type === 'keydown' && FOCUS_KEYS.has((event as KeyboardEvent).key);
}

function isControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(CONTROL_SELECTOR) !== null;
}

/**
 * El uso de la pantalla abierta, guardado fuera de React. React lo lee al pintar con useSyncExternalStore, así que cada
 * pintado ve lo que ya pasó, aunque nadie le haya avisado
 */
function createScreenUse() {
  /** La dirección de la pantalla abierta, null hasta que se monta */
  let open: string | null = null;
  /** La dirección de la pantalla abierta si ya se usó */
  let used: string | null = null;

  const mark = (event: Event) => {
    if (open === null || used === open || isPassing(event) || !isControl(event.target)) return;
    used = open;
  };

  return {
    /** La pantalla que se abre. Otra dirección vuelve a cero */
    open: (pathname: string) => {
      if (open === pathname) return;
      open = pathname;
      used = null;
    },
    // Oye el uso pero nunca avisa a React, para no pintar a mitad de un evento ni entre sus pasos. En la fase de captura,
    // para que un control que detiene el evento no lo esconda
    subscribe: () => {
      for (const type of USE_EVENTS) document.addEventListener(type, mark, true);
      return () => {
        for (const type of USE_EVENTS) document.removeEventListener(type, mark, true);
      };
    },
    used: () => used,
  };
}

/**
 * Si la persona ya usó algún control desde que llegó a pathname, al momento de pintar. Usar la pantalla no vuelve a
 * pintar a quien lo lee. Lo ve la siguiente vez que se pinte por otra razón
 */
export function useScreenInUse(pathname: string): boolean {
  const [screen] = useState(createScreenUse);
  // Antes de que el navegador pueda repartir otro evento, así el primero en la pantalla nueva ya cuenta para ella
  useLayoutEffect(() => {
    screen.open(pathname);
  }, [screen, pathname]);
  return useSyncExternalStore(screen.subscribe, screen.used, screen.used) === pathname;
}
