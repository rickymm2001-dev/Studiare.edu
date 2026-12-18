// La última clase que el alumno abrió, guardada solo en este navegador y por usuario. Continuar del Inicio usa
// primero este dato local, que sabe de la clase recién abierta aunque no se haya reproducido. Si este navegador no
// recuerda ninguna, sigue la del aviso más reciente que guardó el servidor (latestWatchedLessonId en boardModel.ts).
// Solo se guardan el id de la clase y la fecha. Sin almacenamiento disponible, o con un dato roto, todo sigue sin él
import { z } from 'zod';

export const LAST_LESSON_KEY_PREFIX = 'studiare.lastLesson.v1.';

export const LastLessonSchema = z.object({
  lessonId: z.string().min(1).max(64),
  /** ISO 8601 */
  openedAt: z.iso.datetime(),
});
export type LastLesson = z.infer<typeof LastLessonSchema>;

const keyOf = (userId: string): string => `${LAST_LESSON_KEY_PREFIX}${userId}`;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** La última clase abierta de ese usuario, o null si no hay, está rota o el almacenamiento no sirve */
export function readLastLesson(userId: string): LastLesson | null {
  if (userId === '') return null;
  try {
    const raw = storage()?.getItem(keyOf(userId));
    if (raw === null || raw === undefined) return null;
    const parsed = LastLessonSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Guarda la clase recién abierta. Si no se puede guardar, no pasa nada */
export function writeLastLesson(userId: string, lessonId: string, now: Date = new Date()): void {
  if (userId === '') return;
  const value = LastLessonSchema.safeParse({ lessonId, openedAt: now.toISOString() });
  if (!value.success) return;
  try {
    storage()?.setItem(keyOf(userId), JSON.stringify(value.data));
  } catch {
    // Almacenamiento lleno o bloqueado. Continuar vuelve a la primera clase sin terminar
  }
}
