// La nota a medias del campo de una línea. Vive fuera de su panel, porque al cambiar de pestaña, o de Por minuto a
// Esquema, el campo se desmonta. Además se guarda en este navegador, por cuenta y por clase, así pasar a otra clase,
// recargar o cerrar la página sin pulsar Enter no la pierde. Lo demás de los apuntes ya se guarda solo. Se borra al
// agregarla, al vaciar el campo y al cerrar sesión (src/app/localDrafts.ts). Lo que se lee se revisa, porque el
// almacenamiento puede traer cualquier cosa
import { z } from 'zod';
import type { LessonMoment } from '@/engines/lessonMoments';
import { OUTLINE_LIMITS } from '@/engines/outlineLimits';

export const LESSON_NOTE_KEY_PREFIX = 'studiare.clase-nota.v1.';

export interface NoteDraft {
  text: string;
  /** El minuto en que se empezó a escribir. null si el campo está vacío o el video todavía no dice en cuál va */
  at: LessonMoment | null;
  /** La nota dentro de la que se va a guardar, con cómo se le dice. null si va en el primer nivel */
  under: { id: string; label: string } | null;
}

export const EMPTY_NOTE: NoteDraft = { text: '', at: null, under: null };

const NoteDraftSchema = z.object({
  text: z.string().max(OUTLINE_LIMITS.maxFieldLength),
  at: z
    .object({ part: z.number().int().min(1), seconds: z.number().int().nonnegative() })
    .nullable(),
  under: z.object({ id: z.string().min(1), label: z.string() }).nullable(),
});

export interface NoteDraftMemory {
  read: () => NoteDraft;
  write: (draft: NoteDraft) => void;
}

function stored(key: string): NoteDraft {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return EMPTY_NOTE;
    const parsed = NoteDraftSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : EMPTY_NOTE;
  } catch {
    return EMPTY_NOTE;
  }
}

function store(key: string, draft: NoteDraft): void {
  try {
    if (draft.text.trim() === '' && draft.under === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Sin espacio o sin permiso. La nota sigue mientras la clase esté abierta
  }
}

/** La memoria de una clase para una cuenta. Sin cuenta dura lo que la clase abierta */
export function createNoteDraftMemory(userId: string | null, lessonId: string): NoteDraftMemory {
  const key = userId === null ? null : `${LESSON_NOTE_KEY_PREFIX}${userId}.${lessonId}`;
  let kept: NoteDraft | null = null;
  return {
    read: () => (kept ??= key === null ? EMPTY_NOTE : stored(key)),
    write: (draft) => {
      kept = draft;
      if (key !== null) store(key, draft);
    },
  };
}
