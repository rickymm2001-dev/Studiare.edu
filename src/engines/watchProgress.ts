// Cuenta lo que el alumno realmente vio, a partir de los avisos del reproductor (C1, 4.1 del plan de pregrado).
// Función pura. Solo suma el tiempo de reproducción continua. Un salto en la barra no suma, y pausar guarda lo
// pendiente. El servidor vuelve a topar lo que llega (record_lesson_progress), esto solo evita mandar de más

/** Un aviso de timeupdate trae segundos reales. Más que esto entre dos avisos es un salto, no reproducción */
export const MAX_CONTINUOUS_GAP_SECONDS = 3;
/** Cuántos segundos nuevos se juntan antes de mandar un aviso */
export const FLUSH_EVERY_SECONDS = 15;

export interface WatchState {
  /** Segundos del último aviso, o null si no hay uno todavía */
  lastSeconds: number | null;
  /** Segundos vistos que todavía no se mandan, con decimales */
  pending: number;
  /** La posición más lejana a la que se llegó en este paso por el video */
  maxPosition: number;
}

export interface ProgressReport {
  /** Segundos nuevos enteros */
  delta: number;
  /** Posición más lejana, entera */
  position: number;
}

export const initialWatchState = (startAt = 0): WatchState => ({
  lastSeconds: null,
  pending: 0,
  maxPosition: Math.max(0, startAt),
});

/** Procesa un timeupdate. Devuelve el estado nuevo y, si ya toca, lo que hay que mandar */
export function onTimeUpdate(
  state: WatchState,
  seconds: number,
  durationSeconds: number | null,
): { state: WatchState; report: ProgressReport | null } {
  if (!Number.isFinite(seconds) || seconds < 0) return { state, report: null };
  const last = state.lastSeconds;
  const gap = last === null ? 0 : seconds - last;
  const continuous = last !== null && gap > 0 && gap <= MAX_CONTINUOUS_GAP_SECONDS;
  const pending = continuous ? state.pending + gap : state.pending;
  const cap = durationSeconds !== null && durationSeconds > 0 ? durationSeconds : Infinity;
  const next: WatchState = {
    lastSeconds: seconds,
    pending,
    maxPosition: Math.max(state.maxPosition, Math.min(seconds, cap)),
  };
  return pending >= FLUSH_EVERY_SECONDS ? flush(next) : { state: next, report: null };
}

/** Manda lo que haya pendiente, por ejemplo al pausar, al terminar o al salir. Sin nada nuevo no manda */
export function flush(state: WatchState): { state: WatchState; report: ProgressReport | null } {
  const delta = Math.floor(state.pending);
  if (delta < 1) return { state, report: null };
  return {
    state: { ...state, pending: state.pending - delta },
    report: { delta, position: Math.floor(state.maxPosition) },
  };
}

/** Al pausar o buscar otra posición se corta la continuidad, para que el siguiente salto no sume */
export const breakContinuity = (state: WatchState): WatchState => ({ ...state, lastSeconds: null });
