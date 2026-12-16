// Cuándo volver a preguntar por un pago que sigue en camino. Una tarjeta se confirma en segundos, pero un OXXO o un
// SPEI pueden tardar días con la pestaña abierta. Las primeras vueltas van al ritmo normal, después la espera crece
// hasta un minuto, y con la pestaña oculta no se pregunta hasta que el alumno regresa

/** Vueltas al ritmo normal antes de empezar a esperar más */
export const POLL_FAST_ROUNDS = 8;
/** La espera más larga entre dos preguntas */
export const POLL_MAX_MS = 60_000;

/** La espera antes de la vuelta round, contando desde 0 */
export function pollDelay(intervalMs: number, round: number): number {
  if (round < POLL_FAST_ROUNDS) return intervalMs;
  const doubled = intervalMs * 2 ** (round - POLL_FAST_ROUNDS + 1);
  return Math.min(Math.max(intervalMs, POLL_MAX_MS), doubled);
}

/**
 * Llama a run después de delayMs, o cuando la pestaña vuelva a verse si para entonces está oculta. Devuelve la función
 * que lo cancela
 */
export function schedulePoll(run: () => void, delayMs: number): () => void {
  let onVisible: (() => void) | null = null;
  const timer = setTimeout(() => {
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
      run();
      return;
    }
    onVisible = () => {
      if (document.visibilityState === 'hidden') return;
      document.removeEventListener('visibilitychange', listener);
      onVisible = null;
      run();
    };
    const listener = onVisible;
    document.addEventListener('visibilitychange', listener);
  }, delayMs);
  return () => {
    clearTimeout(timer);
    if (onVisible) document.removeEventListener('visibilitychange', onVisible);
  };
}
