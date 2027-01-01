// Dónde se abre una burbuja del calendario y a dónde regresa el foco al cerrarla
import { CALENDAR_TITLE_ID } from './calendarIds';

/** Lo que se tocó para abrirla */
export interface PanelAnchor {
  element: Element;
  /** Dónde estaba, por si se va de la página */
  rect: DOMRect;
  /** A dónde regresa el foco. Casi siempre es lo que se tocó. Con la tecla C es lo que tenía el foco */
  opener: Element;
}

export const anchorAt = (element: Element, opener: Element = element): PanelAnchor => ({
  element,
  rect: element.getBoundingClientRect(),
  opener,
});

/** Dónde está algo si se ve. Lo que está apagado con una clase sigue en la página y mide cero */
export const seenRect = (element: Element | null): DOMRect | null => {
  const rect = element?.isConnected ? element.getBoundingClientRect() : null;
  return rect !== null && rect.width > 0 ? rect : null;
};

/**
 * Lo que ocupa abajo el aviso con Deshacer, para que no tape un botón de una burbuja ni de un menú. En el teléfono y la
 * tableta va arriba de la barra de la app
 */
export const toastRoom = (): number => (window.innerWidth < 1024 ? 152 : 92);

/** Nada tiene el foco. Pasa cuando lo que lo tenía se fue de la página */
const isLost = () => document.activeElement === null || document.activeElement === document.body;

/** Le da el foco y dice si lo tomó. Un hueco del calendario, o algo que no se ve, no lo toma */
const takesFocus = (element: Element | null): boolean => {
  if (!(element instanceof HTMLElement) || !element.isConnected) return false;
  element.focus();
  return document.activeElement === element;
};

/** Si lo que tenía el foco se fue de la pantalla, lo lleva al título del centro */
export const rescueFocus = () => {
  if (isLost()) takesFocus(document.getElementById(CALENDAR_TITLE_ID));
};

/**
 * Regresa el foco al cerrar un panel. Primero a lo que lo abrió. Si ya no está, como cuando la fecha cambió de día, a esa
 * fecha en el calendario o a su renglón, y con una nueva, que no tiene id, a su día. Solo al final al título. Si al cerrarlo
 * se tocó otra cosa, el foco ya es de ella
 */
export function returnFocus(
  anchor: PanelAnchor | null,
  id: string | null,
  day: string | null,
): void {
  if (!isLost()) return;
  const places =
    id === null ? [`[data-day="${day ?? ''}"]`] : [`[data-piece="${id}"]`, `[data-entry="${id}"]`];
  const back = [
    anchor?.opener ?? null,
    ...places.flatMap((place) => [...document.querySelectorAll(place)]),
  ];
  if (!back.some(takesFocus)) rescueFocus();
}
