// Las tarjetas de la clase, contadas una sola vez para Practicar y para la lista de Tarjetas. Una nota puede dar dos, una para
// cada lado, así que se cuentan tarjetas y no notas. Las suspendidas no salen al practicar y se cuentan aparte
import type { Repositories } from '@/data/repos/types';
import { isLive, type Note } from '@/data/schemas/decks';
import { suspendedCardIds } from '@/engines/suspension';

export interface NoteCards {
  ready: number;
  suspended: number;
}

export interface LessonCards {
  /** Las notas vivas del mazo, en el orden en que se guardaron */
  notes: Note[];
  /** Cuántas tarjetas salen al practicar */
  ready: number;
  suspended: number;
  byNote: ReadonlyMap<string, NoteCards>;
}

const NO_CARDS: NoteCards = { ready: 0, suspended: 0 };

export async function loadLessonCards(
  repos: Pick<Repositories, 'notes' | 'cards' | 'events'>,
  userId: string,
  lessonDeckId: string,
): Promise<LessonCards> {
  const notes = (await repos.notes.listAllByDeck(lessonDeckId)).filter(isLive);
  const byNote = new Map<string, NoteCards>();
  let ready = 0;
  let suspended = 0;
  if (notes.length === 0) return { notes, ready, suspended, byNote };
  const [cards, events] = await Promise.all([
    repos.cards.listAllForNotes(notes.map((note) => note.id)),
    repos.events.query({ userId, types: ['cards_suspended', 'cards_unsuspended'] }),
  ]);
  const away = suspendedCardIds(events);
  for (const card of cards) {
    if (!isLive(card) || card.deckId !== lessonDeckId) continue;
    const isAway = away.has(card.id);
    const counted = byNote.get(card.noteId) ?? NO_CARDS;
    byNote.set(card.noteId, {
      ready: counted.ready + (isAway ? 0 : 1),
      suspended: counted.suspended + (isAway ? 1 : 0),
    });
    if (isAway) suspended += 1;
    else ready += 1;
  }
  return { notes, ready, suspended, byNote };
}
