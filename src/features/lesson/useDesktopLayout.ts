// Si la ventana es de computadora (lg, 1024 px en adelante). La clase pinta dos maquetas distintas, la de
// computadora con panel a un lado y la de teléfono con pestañas, y solo monta una de ellas, así los apuntes y las
// tarjetas no existen dos veces. Sin matchMedia, como en las pruebas, vale false
import { useSyncExternalStore } from 'react';

const QUERY = '(min-width: 1024px)';

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const list = window.matchMedia(QUERY);
  list.addEventListener('change', onChange);
  return () => {
    list.removeEventListener('change', onChange);
  };
}

function snapshot(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;
}

export function useDesktopLayout(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
