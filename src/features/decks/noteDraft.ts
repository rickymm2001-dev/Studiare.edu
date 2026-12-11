// Lo común de los formularios de tarjeta a mano. Los tipos que se ofrecen y el borrador vacío de cada uno
import type { NoteDraft, NoteKind } from '@/data/usecases/manualDecks';

/** Los tipos de tarjeta en el orden en que se ofrecen */
export const NOTE_KINDS: readonly NoteKind[] = ['basic', 'basic_reverse', 'cloze'];

export const emptyDraft = (kind: NoteKind): NoteDraft => {
  switch (kind) {
    case 'basic':
    case 'basic_reverse':
      return { kind, front: '', back: '' };
    case 'cloze':
      return { kind, text: '', extra: '' };
  }
};
