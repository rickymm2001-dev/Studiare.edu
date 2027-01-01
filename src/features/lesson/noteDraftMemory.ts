// La nota a medias del campo de una línea. Vive fuera de su panel, porque al cambiar de pestaña, o de Por minuto a
// Esquema, el campo se desmonta
import type { LessonMoment } from '@/engines/lessonMoments';

export interface NoteDraft {
  text: string;
  /** El minuto en que se empezó a escribir. null si el campo está vacío o el video todavía no dice en cuál va */
  at: LessonMoment | null;
  /** La nota dentro de la que se va a guardar, con cómo se le dice. null si va en el primer nivel */
  under: { id: string; label: string } | null;
}

export const EMPTY_NOTE: NoteDraft = { text: '', at: null, under: null };

export interface NoteDraftMemory {
  read: () => NoteDraft;
  write: (draft: NoteDraft) => void;
}

/** Una memoria nueva, que dura lo que la clase abierta. No se guarda en el navegador */
export function createNoteDraftMemory(): NoteDraftMemory {
  let kept = EMPTY_NOTE;
  return {
    read: () => kept,
    write: (draft) => {
      kept = draft;
    },
  };
}
