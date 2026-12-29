// La tarjeta rápida a medias de una clase. Vive fuera de su panel, porque al cambiar de pestaña el panel se desmonta
import type { NoteDraft } from '@/data/usecases/manualDecks';

export interface CardDraftMemory {
  read: () => NoteDraft | null;
  write: (draft: NoteDraft) => void;
}

/** Una memoria nueva, que dura lo que la clase abierta. No se guarda en el navegador */
export function createCardDraftMemory(): CardDraftMemory {
  let kept: NoteDraft | null = null;
  return {
    read: () => kept,
    write: (draft) => {
      kept = draft;
    },
  };
}
