// La tarjeta rápida a medias de una clase. Vive fuera de su panel, porque al cambiar de pestaña el panel se desmonta
import type { NoteDraft } from '@/data/usecases/manualDecks';

export interface CardDraftMemory {
  read: () => NoteDraft | null;
  write: (draft: NoteDraft) => void;
  /** Si hay algo escrito sin guardar. Con subscribe sirve para preguntar antes de recargar */
  hasText: () => boolean;
  subscribe: (listener: () => void) => () => void;
}

const written = (draft: NoteDraft) =>
  (draft.kind === 'cloze' ? draft.text + draft.extra : draft.front + draft.back).trim() !== '';

/** Una memoria nueva, que dura lo que la clase abierta. No se guarda en el navegador */
export function createCardDraftMemory(): CardDraftMemory {
  let kept: NoteDraft | null = null;
  const listeners = new Set<() => void>();
  return {
    read: () => kept,
    write: (draft) => {
      kept = draft;
      for (const listener of listeners) listener();
    },
    hasText: () => kept !== null && written(kept),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
