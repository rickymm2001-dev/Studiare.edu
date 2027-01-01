import { TOUR_SCREEN_ATTRIBUTE } from './steps';
import { ANCHOR_POLL_MS } from './stepTarget';

/**
 * Lleva el foco al título de Inicio al terminar (4.2). La pantalla puede estar cargando, así que espera
 * hasta 3 segundos a que aparezca. Es una función suelta porque el recorrido ya se desmontó cuando corre
 */
export function focusHomeTitle(): void {
  let tries = 0;
  const attempt = () => {
    const title = document.querySelector<HTMLElement>(`[${TOUR_SCREEN_ATTRIBUTE}="home"] h1`);
    if (title) {
      title.focus();
      return;
    }
    tries += 1;
    if (tries < 60) window.setTimeout(attempt, ANCHOR_POLL_MS);
  };
  window.setTimeout(attempt, 0);
}
