import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * Si un elemento mide a lo ancho al menos estos rem. Es la consulta de contenedor para lo que se decide en React, como pintar
 * una tabla o sus tarjetas. Va en rem para que con la letra más grande pida más lugar, y mide el elemento porque con el menú
 * abierto la ventana dice que cabe y no cabe. Sin un mínimo, o sin ResizeObserver como en jsdom, responde que sí
 */
export function useContainerFits(
  ref: RefObject<HTMLElement | null>,
  minRem: number | undefined,
): boolean {
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || minRem === undefined || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const { width } = element.getBoundingClientRect();
      // Escondido mide cero, y eso no dice nada de su lugar
      if (width <= 0) return;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setFits(width >= minRem * rem);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [ref, minRem]);
  return fits;
}
