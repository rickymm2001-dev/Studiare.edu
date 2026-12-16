import { useEffect, useRef } from 'react';

/**
 * Llama a onRestored cuando el navegador regresa a esta página desde su caché de atrás y adelante (bfcache), por
 * ejemplo al volver de la página de pago con el botón de atrás. React no vuelve a montar nada en ese caso, así que
 * un botón que quedó en «Procesando…» se quedaría así sin esto
 */
export function usePageRestored(onRestored: () => void): void {
  const latest = useRef(onRestored);
  useEffect(() => {
    latest.current = onRestored;
  });
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) latest.current();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);
}
