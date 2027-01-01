// En el teléfono lo de la clase corre por debajo del video fijo. Una nota a medio pasar se entiende, pero de un renglón de
// botones, como las pestañas o Por minuto y Esquema, quedaba una tira cortada pegada al video. Con esto un renglón se ve entero
// o no se ve. Se marca con data-tucked y lesson.css lo esconde, sin pasar por React para no pintar los apuntes en cada cuadro
import { useEffect, type RefObject } from 'react';

/** Si el video tapa al menos un pedazo del renglón. Escondido, sin alto, no cuenta */
export const isCut = (row: { top: number; bottom: number }, videoBottom: number): boolean =>
  row.bottom > row.top && row.top < videoBottom - 1;

export function useTuckUnder(
  root: RefObject<HTMLElement | null>,
  /** Los renglones que se cuidan */
  selector: string,
  on: boolean,
): void {
  useEffect(() => {
    const element = root.current;
    if (!on || !element) return;
    let frame = 0;
    const rows = () => element.querySelectorAll(selector);
    const measure = () => {
      const video = element.querySelector('[data-lesson-video]');
      if (!video) return;
      const { bottom } = video.getBoundingClientRect();
      for (const row of rows()) {
        row.toggleAttribute('data-tucked', isCut(row.getBoundingClientRect(), bottom));
      }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      for (const row of rows()) row.removeAttribute('data-tucked');
    };
  }, [root, selector, on]);
}
