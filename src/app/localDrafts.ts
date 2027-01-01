// Lo que un alumno dejó a medias y solo vive en el navegador. Lo borran por igual cerrar sesión, Borrar mis datos y
// Eliminar mi cuenta, para que en una computadora compartida no quede nada escrito por él
import { CALENDAR_PREFS_KEY_PREFIX } from '@/features/calendar/calendarPrefsKey';
import { LAST_LESSON_KEY_PREFIX } from '@/features/home/student/lastLesson';
import { NUDGE_STORAGE_KEY } from '@/features/invite/nudgeKey';
import { DOUBTS_KEY_PREFIX } from '@/features/lesson/doubts';
import { LESSON_NOTE_KEY_PREFIX } from '@/features/lesson/noteDraftMemory';
import { EXAM_DRAFT_PREFIX } from '@/features/partialExam/examDraft';
import { QUIZ_DRAFT_PREFIX } from '@/features/quiz/quizDraftStore';

/**
 * Las respuestas a medias. Las marcas de la racha, lo visto de cada clase y el último resultado se quedan al cerrar
 * sesión, porque solo llevan ids y fechas y la racha no tiene otra copia
 */
export const DRAFT_PREFIXES = [EXAM_DRAFT_PREFIX, QUIZ_DRAFT_PREFIX] as const;

export function storedKeys(prefix: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(prefix));
  } catch {
    return [];
  }
}

/**
 * Quita las respuestas a medias, las dudas escritas, las notas de clase sin agregar, la última clase abierta, cómo dejó su
 * Calendario y cuándo vio el aviso para invitar
 */
export function removeLocalDrafts(): void {
  for (const prefix of [
    ...DRAFT_PREFIXES,
    DOUBTS_KEY_PREFIX,
    LESSON_NOTE_KEY_PREFIX,
    LAST_LESSON_KEY_PREFIX,
    CALENDAR_PREFS_KEY_PREFIX,
    NUDGE_STORAGE_KEY,
  ]) {
    for (const key of storedKeys(prefix)) {
      try {
        localStorage.removeItem(key);
      } catch {
        // Almacenamiento bloqueado. No hay nada que quitar
      }
    }
  }
}
