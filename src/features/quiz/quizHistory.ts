// Cuentas de la pantalla de inicio y del historial. Funciones puras, sin React
import type { QuizOverview } from '@/data/catalog/quizzes';
import { storedAnswerCount, type StoredQuizDraft } from './quizDraftStore';

/** Lo que el alumno puede retomar al llegar a la pantalla de inicio */
export type QuizResume =
  | { kind: 'none' }
  /** Sin tiempo. Hay respuestas guardadas en este dispositivo */
  | { kind: 'answers'; count: number; savedAt: number }
  /**
   * Con tiempo. Un intento ya está corriendo. estimated es que lo dice este dispositivo y no el servidor, porque la
   * base todavía no tiene quiz_overview. savedCount son las respuestas guardadas de ese mismo intento
   */
  | { kind: 'running'; secondsLeft: number; savedCount: number; estimated: boolean };

export function resumeState(
  overview: QuizOverview,
  stored: StoredQuizDraft | null,
  now: number,
): QuizResume {
  const count = storedAnswerCount(stored);
  if (overview.open !== null) {
    return {
      kind: 'running',
      secondsLeft: overview.open.secondsLeft,
      savedCount: stored?.attemptId === overview.open.attemptId ? count : 0,
      estimated: false,
    };
  }
  // El servidor ya dijo que no hay intento corriendo. Lo guardado de uno con tiempo es de un intento que ya cerró
  if (stored === null) return { kind: 'none' };
  if (stored.attemptId !== null) {
    if (overview.source === 'direct' && stored.deadline !== null && stored.deadline > now) {
      return {
        kind: 'running',
        secondsLeft: Math.ceil((stored.deadline - now) / 1000),
        savedCount: count,
        estimated: true,
      };
    }
    return { kind: 'none' };
  }
  const timed = overview.quiz !== null && overview.quiz.timeLimitSeconds !== null;
  return !timed && count > 0
    ? { kind: 'answers', count, savedAt: stored.savedAt }
    : { kind: 'none' };
}

/** Una calificación de 0 a 100 como entero para mostrar. null se queda en null */
export function roundScore(score: number | null): number | null {
  return score === null ? null : Math.round(score);
}

/** Minutos de un tiempo límite en segundos, al menos uno */
export function limitMinutes(seconds: number): number {
  return Math.max(1, Math.round(seconds / 60));
}

/** Fecha y hora de un intento en español de México, como 20 de enero de 2027, 10:05 */
export function attemptDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('es-MX', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Solo la fecha, como 20 de enero de 2027 */
export function dayDate(value: string | number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
}
