// El punto señalado de una gráfica de líneas, con el puntero o con el teclado. Las flechas pasan de uno en uno, Inicio y
// Fin van a las orillas y Escape lo quita. Lo comparten series-lines.tsx y price-line.tsx
import { useState, type KeyboardEvent, type PointerEvent } from 'react';

interface ChartCursor {
  /** El índice señalado, o null */
  active: number | null;
  handlers: {
    onPointerMove: (event: PointerEvent<SVGSVGElement>) => void;
    onPointerDown: (event: PointerEvent<SVGSVGElement>) => void;
    onPointerLeave: () => void;
    onBlur: () => void;
    onKeyDown: (event: KeyboardEvent) => void;
  };
}

/** x0 y x1 son donde caen el primer punto y el último, en las unidades del dibujo, que mide width */
export function useChartCursor(count: number, x0: number, x1: number, width: number): ChartCursor {
  const [index, setIndex] = useState<number | null>(null);
  const last = count - 1;
  // Al cambiar de periodo puede haber menos puntos que antes
  const active = index !== null && index <= last ? index : null;
  const clear = () => {
    setIndex(null);
  };
  const pick = (event: PointerEvent<SVGSVGElement>) => {
    if (count === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * width;
    const nearest = Math.round(((at - x0) / Math.max(x1 - x0, 1)) * last);
    setIndex(Math.min(Math.max(nearest, 0), last));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (count === 0) return;
    if (event.key === 'ArrowRight') setIndex(Math.min((active ?? -1) + 1, last));
    else if (event.key === 'ArrowLeft') setIndex(Math.max((active ?? count) - 1, 0));
    else if (event.key === 'Home') setIndex(0);
    else if (event.key === 'End') setIndex(last);
    else if (event.key === 'Escape' && active !== null) clear();
    else return;
    event.preventDefault();
  };
  return {
    active,
    handlers: {
      onPointerMove: pick,
      onPointerDown: pick,
      onPointerLeave: clear,
      onBlur: clear,
      onKeyDown,
    },
  };
}
