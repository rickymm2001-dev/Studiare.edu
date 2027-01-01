// Dónde está el elemento señalado y cuánto mide el globo. Lo usan el globo de los pasos y el de los capítulos
import { useCallback, useSyncExternalStore } from 'react';
import type { Rect, Size } from './placement';

// ===================================================================== Dónde está el elemento

/** Las medidas de la ventana y del elemento en una sola cadena, para que React sepa cuándo cambiaron */
function measureKey(target: HTMLElement | null): string {
  const view = `${String(window.innerWidth)}x${String(window.innerHeight)}`;
  if (target?.isConnected !== true) return view;
  const box = target.getBoundingClientRect();
  const edges = [box.left, box.top, box.width, box.height].map((edge) => String(Math.round(edge)));
  return [view, ...edges].join(',');
}

function parseMeasure(key: string): { viewport: Size; box: Rect | null } {
  const [view = '0x0', ...rest] = key.split(',');
  const [width = 0, height = 0] = view.split('x').map(Number);
  const [left = 0, top = 0, boxWidth = 0, boxHeight = 0] = rest.map(Number);
  const box =
    boxWidth > 0 && boxHeight > 0 ? { left, top, width: boxWidth, height: boxHeight } : null;
  return { viewport: { width, height }, box };
}

/**
 * Dónde está el elemento señalado y qué tan grande es la ventana, al día cuando la ventana cambia de
 * tamaño, la página se desplaza o el elemento se mueve. Un repaso cada medio segundo atrapa lo que no
 * avisa, como una letra que termina de cargar
 */
export function useTargetBox(target: HTMLElement | null) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      window.addEventListener('resize', onChange);
      window.addEventListener('scroll', onChange, true);
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onChange);
      if (target) observer?.observe(target);
      const timer = window.setInterval(onChange, 500);
      return () => {
        window.removeEventListener('resize', onChange);
        window.removeEventListener('scroll', onChange, true);
        observer?.disconnect();
        window.clearInterval(timer);
      };
    },
    [target],
  );
  const key = useSyncExternalStore(
    subscribe,
    () => measureKey(target),
    () => '0x0',
  );
  return parseMeasure(key);
}

/** Cuánto mide el globo, para colocarlo sin que se salga. null mientras no se ha pintado */
export function useBoxSize(element: HTMLElement | null): Size | null {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!element || typeof ResizeObserver === 'undefined') return () => undefined;
      const observer = new ResizeObserver(onChange);
      observer.observe(element);
      return () => {
        observer.disconnect();
      };
    },
    [element],
  );
  const key = useSyncExternalStore(
    subscribe,
    () => {
      if (!element) return '';
      const box = element.getBoundingClientRect();
      return `${String(Math.round(box.width))}x${String(Math.round(box.height))}`;
    },
    () => '',
  );
  if (key === '') return null;
  const [width = 0, height = 0] = key.split('x').map(Number);
  return { width, height };
}
