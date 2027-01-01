// Dónde se abre una burbuja del calendario y a dónde regresa el foco al cerrarla
import { useReturnFocus } from '@/ui/hooks/use-return-focus';
import { CALENDAR_TITLE_ID } from './calendarIds';

/** Lo que se tocó para abrirla */
export interface PanelAnchor {
  element: Element;
  /** Dónde estaba, por si se va de la página */
  rect: DOMRect;
}

export const anchorAt = (element: Element): PanelAnchor => ({
  element,
  rect: element.getBoundingClientRect(),
});

/** Dónde está algo si se ve. Lo que está apagado con una clase sigue en la página y mide cero */
export const seenRect = (element: Element | null): DOMRect | null => {
  const rect = element?.isConnected ? element.getBoundingClientRect() : null;
  return rect !== null && rect.width > 0 ? rect : null;
};

/** Si lo que tenía el foco se fue de la pantalla, lo lleva al título del centro */
export const rescueFocus = () => {
  const active = document.activeElement;
  if (active === null || active === document.body) {
    document.getElementById(CALENDAR_TITLE_ID)?.focus();
  }
};

/** El foco regresa a donde estaba. Si lo que lo tenía ya no está, va al título del centro */
export function usePanelFocus() {
  const returnFocus = useReturnFocus();
  return {
    onOpenAutoFocus: returnFocus.onOpenAutoFocus,
    onCloseAutoFocus: (event: Event) => {
      returnFocus.onCloseAutoFocus(event);
      rescueFocus();
    },
  };
}
