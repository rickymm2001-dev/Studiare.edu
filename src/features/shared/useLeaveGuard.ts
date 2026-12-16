import { useEffect } from 'react';

/**
 * Mientras active sea true, el navegador pregunta antes de cerrar o recargar la página. Sirve para no perder sin aviso
 * algo que va a medias, como un video que se está subiendo
 */
export function useLeaveGuard(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [active]);
}
