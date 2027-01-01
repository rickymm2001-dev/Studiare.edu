// El toque que sobra de un doble toque. Mostrar respuesta y las calificaciones salen en el mismo lugar, así que quien
// tocaba dos veces seguidas calificaba Bien sin haber leído la respuesta, y una calificación ya no se borra. Lo que
// aparece no toma toques ni clics por un momento. El teclado no espera, porque ahí no hay nada que se encime
import { useCallback, useLayoutEffect, useRef, type MouseEvent } from 'react';

/** Cuánto dura. Un doble toque trae menos de 300 ms entre uno y otro, y leer una respuesta toma más que esto */
export const TAP_GUARD_MS = 450;

/** Dice si un clic llegó demasiado pronto. El tiempo cuenta desde que se monta o desde que cambia shown */
export function useTapGuard(shown: string): (event: MouseEvent) => boolean {
  const since = useRef(0);
  useLayoutEffect(() => {
    since.current = performance.now();
  }, [shown]);
  // Activar un botón con Enter o Espacio también da un clic, pero con la cuenta en cero
  return useCallback(
    (event) => event.detail > 0 && performance.now() - since.current < TAP_GUARD_MS,
    [],
  );
}
