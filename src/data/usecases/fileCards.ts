// Tarjetas desde los archivos del alumno (docs/TARJETAS_DESDE_ARCHIVOS.md). Lo que toca la base. Las tarjetas caen en
// un mazo propio con el nombre del archivo, que se crea la primera vez y se reutiliza después. Una tarjeta hecha a mano
// lleva como cita la frase literal del pasaje y su fuente, y nace en borrador como toda tarjeta del alumno. Las que
// propone la IA se guardan con saveProposals de aiCards.ts, en el mismo mazo.
import type { PlanKey } from '../../config/billing';
import { isQuoteInPassage } from '../../engines/filePassages';
import type { DataApi } from '../context';
import { isLive, type Deck, type Note } from '../schemas/decks';
import type { User } from '../schemas/people';
import {
  cardOrdinals,
  createManualDeck,
  DECK_NAME_MAX,
  manualNoteOf,
  ownManualDeck,
  reconcileCards,
  validateDraft,
  type NoteDraft,
} from './manualDecks';

type Api = Pick<DataApi, 'repos'>;
type Person = Pick<User, 'id'>;

/**
 * La cuota diaria de propuestas con IA de quien tiene el alcance ai (Max o Ultra) se cuenta como la de un plan de pago,
 * con la misma bitácora de llamadas de aiCards.ts. Todos los planes de pago comparten AI_CARDS_PER_DAY_PAID. El
 * servidor tiene sus propios topes
 */
export const AI_SCOPE_QUOTA_PLAN: PlanKey = 'monthly';

/** Largo máximo del nombre de la fuente que se guarda en cada tarjeta (NoteSchema.sourceTitle) */
export const SOURCE_TITLE_MAX = 200;
/** Largo máximo de la cita (NoteSchema.sourceQuote) */
export const QUOTE_MAX = 2000;

export class QuoteNotInPassageError extends Error {
  constructor() {
    super('La cita no está tal cual en el pasaje');
    this.name = 'QuoteNotInPassageError';
  }
}

const deckNameOf = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, DECK_NAME_MAX);

/**
 * El mazo propio del alumno con ese nombre, en la raíz. Si no existe se crea. Así un segundo archivo con el mismo
 * nombre, o escribir el nombre de un mazo propio que ya tiene, junta las tarjetas en él
 */
export async function fileDeck(
  api: Api,
  user: Person,
  name: string,
  now: Date = new Date(),
): Promise<Deck> {
  const clean = deckNameOf(name);
  if (clean === '') throw new RangeError('El mazo necesita un nombre');
  const existing = (await api.repos.decks.list()).find(
    (deck) =>
      deck.ownerId === user.id &&
      deck.origin === 'manual' &&
      !deck.parentId &&
      isLive(deck) &&
      deck.name.toLocaleLowerCase('es-MX') === clean.toLocaleLowerCase('es-MX'),
  );
  if (existing) return existing;
  return createManualDeck(api, user, { name: clean }, now);
}

export interface QuotedCardInput {
  deckId: string;
  front: string;
  back: string;
  /** La frase literal que respalda la tarjeta */
  quote: string;
  /** El pasaje de donde sale la frase. Se revisa que la frase esté en él */
  passage: string;
  /** El nombre del archivo o del texto pegado */
  sourceTitle: string;
}

/**
 * Guarda una tarjeta hecha a mano con su cita. Es del alumno (origen manual) y queda en borrador. Falla si la cita no
 * está tal cual en el pasaje, si la tarjeta no es válida o si el mazo no es suyo
 */
export async function saveQuotedCard(
  api: Api,
  user: Person,
  input: QuotedCardInput,
  now: Date = new Date(),
): Promise<Note> {
  const quote = input.quote.replace(/\s+/g, ' ').trim();
  if (!isQuoteInPassage(quote, input.passage) || quote.length > QUOTE_MAX) {
    throw new QuoteNotInPassageError();
  }
  const draft: NoteDraft = { kind: 'basic', front: input.front.trim(), back: input.back.trim() };
  const error = validateDraft(draft);
  if (error) throw new RangeError(`La tarjeta no es válida (${error})`);
  await ownManualDeck(api, user, input.deckId);
  const stamp = now.toISOString();
  const title = input.sourceTitle.replace(/\s+/g, ' ').trim().slice(0, SOURCE_TITLE_MAX);
  const note: Note = {
    ...manualNoteOf({ deckId: input.deckId, draft, tags: [], outline: null, stamp }),
    sourceQuote: quote,
    ...(title !== '' ? { sourceTitle: title } : {}),
  };
  await api.repos.notes.put(note);
  await api.repos.cards.putMany(reconcileCards(note, cardOrdinals(draft), [], false, stamp));
  return note;
}
