// Mide las tarjetas de Resumen y dice dónde va cada una (balance.ts). Cada tarjeta se reconoce por su data-card. El alto de
// una casi no cambia al pasar de una columna angosta a otra, así que moverla no cambia la cuenta
import { useEffect, useState } from 'react';
import { balance, type Heights, type Placement } from './balance';

const START: Placement = { reviews: 'side', dates: 'side' };

/** grid es el contenedor de las dos columnas, que se guarda con setGrid */
export function useBalance(active: boolean) {
  const [at, setAt] = useState<Placement>(START);
  const [grid, setGrid] = useState<HTMLElement | null>(null);

  // Después de cada pintada, porque las tarjetas aparecen y cambian de columna
  useEffect(() => {
    if (!active || !grid || typeof ResizeObserver !== 'function') return;
    const measure = () => {
      const height = (key: keyof Heights) =>
        grid.querySelector<HTMLElement>(`[data-card="${key}"]`)?.offsetHeight ?? 0;
      const next = balance({
        attend: height('attend'),
        chart: height('chart'),
        courses: height('courses'),
        quizzes: height('quizzes'),
        reviews: height('reviews'),
        dates: height('dates'),
      });
      setAt((now) => (now.reviews === next.reviews && now.dates === next.dates ? now : next));
    };
    const watching = new ResizeObserver(measure);
    watching.observe(grid);
    for (const card of grid.querySelectorAll('[data-card]')) watching.observe(card);
    return () => {
      watching.disconnect();
    };
  });

  return { at: active ? at : START, setGrid };
}
