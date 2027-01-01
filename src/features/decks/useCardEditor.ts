// Lo que hace el editor de tarjeta en su propia pantalla, sin pintarlo. Carga los mazos que el alumno puede cambiar con sus
// tarjetas, lleva lo que se está escribiendo y lo guarda con los mismos casos de uso que los demás editores
import { useMemo, useState } from 'react';
import { useDataApi } from '@/data/context';
import { newId } from '@/data/ids';
import { useLiveData } from '@/data/hooks';
import { isEditableDeck, type Deck, type Note } from '@/data/schemas/decks';
import { saveNoteAndSignals } from '@/data/usecases/aiCards';
import {
  cardOrdinals,
  createManualDeck,
  draftOf,
  sameDraft,
  validateDraft,
  type DraftError,
  type NoteDraft,
} from '@/data/usecases/manualDecks';
import { checkCardQuality } from '@/engines/cardQuality';
import { flattenDeckTree } from '@/engines/deckTree';
import { buildDuplicateIndex, findDuplicates } from '@/engines/duplicates';
import { reviewStudyText } from '@/i18n/reviewStudy';
import type { ReadySession } from '../shared/RequireSession';
import { useDebouncedValue } from '../shared/useDebouncedValue';
import { followedDeckIds } from './followed';
import { emptyDraft } from './noteDraft';

/** Pausa tras teclear antes de revisar la tarjeta, para no anunciar cada letra al lector de pantalla */
const HINTS_DELAY_MS = 500;

export interface EditorSource {
  /** Los mazos que el alumno puede cambiar, en orden de árbol y con su nivel */
  decks: { deck: Deck; depth: number }[];
  /** Las tarjetas de esos mazos, la más nueva primero */
  notes: Note[];
  /** Cuántas cartas da cada mazo */
  cardCount: ReadonlyMap<string, number>;
  /** Todas las que estudia, para avisar de duplicados */
  followedNotes: Note[];
}

/** undefined mientras carga */
export function useEditorSource(session: ReadySession): EditorSource | undefined {
  const api = useDataApi();
  const { isDemo } = session;
  const userId = session.user.id;
  const followedKey = session.settings.followedDecks.join(',');
  return useLiveData(async () => {
    const [decks, notes, cards] = await Promise.all([
      api.repos.decks.list(),
      api.repos.notes.list(),
      api.repos.cards.list(),
    ]);
    const own = decks.filter((deck) => isEditableDeck(deck, userId));
    const ownIds = new Set(own.map((deck) => deck.id));
    const followed = followedDeckIds(
      {
        isDemo,
        user: { id: userId },
        settings: { followedDecks: followedKey === '' ? [] : followedKey.split(',') },
      },
      decks,
    );
    const cardCount = new Map<string, number>();
    for (const card of cards) cardCount.set(card.deckId, (cardCount.get(card.deckId) ?? 0) + 1);
    return {
      decks: flattenDeckTree(own),
      notes: notes
        .filter((note) => ownIds.has(note.deckId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      cardCount,
      followedNotes: notes.filter((note) => followed.has(note.deckId)),
    };
  }, [api.repos, isDemo, userId, followedKey]);
}

const isBlank = (draft: NoteDraft) =>
  draft.kind === 'cloze'
    ? draft.text.trim() === '' && draft.extra.trim() === ''
    : draft.front.trim() === '' && draft.back.trim() === '';

export function useCardEditor({
  session,
  source,
  deck,
  note,
}: {
  session: ReadySession;
  source: EditorSource;
  /** Dónde se guarda. Sin ninguno se crea el primero al guardar */
  deck: Deck | undefined;
  /** La que se edita. Sin ella se escribe una nueva */
  note: Note | undefined;
}) {
  const api = useDataApi();
  const [base, setBase] = useState<NoteDraft>(() => (note ? draftOf(note) : emptyDraft('basic')));
  const [draft, setDraft] = useState<NoteDraft>(base);
  const [error, setError] = useState<DraftError | 'save' | null>(null);
  const [saving, setSaving] = useState(false);
  // Fijo mientras dure la pantalla, así un segundo intento no crea otro mazo
  const [firstDeckId] = useState(newId);

  const blank = isBlank(draft);
  // En una nueva cambiar solo el tipo no cuenta como algo escrito
  const dirty = note ? !sameDraft(draft, base) : !blank;

  const change = (next: NoteDraft) => {
    setDraft(next);
    setError(null);
  };

  /** Guarda y dice en qué mazo quedó y cuántas tarjetas son, o null si no se pudo */
  const save = async (): Promise<{ deckId: string; cards: number } | null> => {
    // Un doble toque no guarda dos veces la misma tarjeta
    if (saving) return null;
    const problem = validateDraft(draft);
    if (problem) {
      setError(problem);
      return null;
    }
    setSaving(true);
    try {
      const deckId =
        note?.deckId ??
        deck?.id ??
        (
          await createManualDeck(api, session.user, {
            name: reviewStudyText.editor.firstDeck,
            id: firstDeckId,
          })
        ).id;
      await saveNoteAndSignals(api, session.user, {
        deckId,
        draft,
        ...(note ? { noteId: note.id } : {}),
      });
      setError(null);
      // La nueva se queda en el mismo tipo, para escribir la siguiente seguida
      const next = note ? draft : emptyDraft(draft.kind);
      setBase(next);
      setDraft(next);
      return { deckId, cards: cardOrdinals(draft).length };
    } catch {
      setError('save');
      return null;
    } finally {
      setSaving(false);
    }
  };

  // Al limpiar tras guardar los avisos se van de una vez, si no la recién guardada saldría como duplicada de sí misma
  const paused = useDebouncedValue(draft, HINTS_DELAY_MS);
  const settled = blank ? draft : paused;
  const issues = useMemo(() => checkCardQuality(settled), [settled]);
  const { followedNotes } = source;
  const index = useMemo(() => buildDuplicateIndex(followedNotes), [followedNotes]);
  const noteId = note?.id;
  const duplicates = useMemo(
    () => findDuplicates(settled, index, noteId ? { excludeId: noteId } : {}),
    [settled, index, noteId],
  );

  return {
    draft,
    change,
    error,
    saving,
    blank,
    dirty,
    /** Si ya tiene todo para guardarse */
    complete: validateDraft(draft) === null,
    save,
    issues,
    duplicates,
  };
}
