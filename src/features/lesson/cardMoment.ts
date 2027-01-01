// A qué minuto de la clase pertenece una tarjeta. El suyo, o el de la línea de los apuntes de la que salió
import type { Note } from '@/data/schemas/decks';
import type { LessonMoment, MomentMap } from '@/engines/lessonMoments';

export function cardMoment(note: Note, outlineId: string, moments: MomentMap): LessonMoment | null {
  if (note.lessonAt) return { part: note.lessonAt.part, seconds: note.lessonAt.seconds };
  if (note.outlineId !== outlineId || !note.outlineNodeId) return null;
  return moments[note.outlineNodeId] ?? null;
}
