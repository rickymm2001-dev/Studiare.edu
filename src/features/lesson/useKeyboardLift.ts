// El pie de los apuntes se queda arriba del teclado del teléfono. El teclado de Android y el de iPhone no cambian el alto de la
// ventana, solo lo que se ve de ella (visualViewport), así que algo fijo abajo quedaba detrás de él. Se escribe en una variable
// de CSS (noteBarClasses), sin pasar por React
import { useEffect, type RefObject } from 'react';

/** Lo que tapa el teclado. Ampliar con dos dedos también encoge lo que se ve, y no es un teclado */
export function keyboardHeight(
  page: number,
  viewport: Pick<VisualViewport, 'height' | 'offsetTop' | 'scale'>,
): number {
  if (Math.abs(viewport.scale - 1) > 0.01) return 0;
  return Math.max(0, Math.round(page - viewport.offsetTop - viewport.height));
}

export function useKeyboardLift(root: RefObject<HTMLElement | null>, on: boolean): void {
  useEffect(() => {
    const element = root.current;
    const viewport = window.visualViewport;
    if (!on || !element || !viewport) return;
    const write = () => {
      const height = keyboardHeight(document.documentElement.clientHeight, viewport);
      element.style.setProperty('--notes-keyboard', `${String(height)}px`);
    };
    write();
    viewport.addEventListener('resize', write);
    // En iPhone lo que se ve se recorre dentro de la página sin cambiar de tamaño
    viewport.addEventListener('scroll', write);
    return () => {
      viewport.removeEventListener('resize', write);
      viewport.removeEventListener('scroll', write);
      element.style.removeProperty('--notes-keyboard');
    };
  }, [root, on]);
}
