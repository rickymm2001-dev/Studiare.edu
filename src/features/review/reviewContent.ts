// Lo que Repasar y su sesión leen de este dispositivo. La bitácora, los mazos, las tarjetas y sus notas, y lo que sale de
// ellos, como en qué mazo está cada tarjeta, de qué tema es y cuáles puede editar el alumno. La bitácora cambia varias
// veces con cada calificación, así que todo esto se guarda y solo se rehace si cambian los mazos o las tarjetas (14.4)
import { useCallback, useMemo } from 'react';
import { isPregradoBuild } from '@/config/audience';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import {
  isEditableDeck,
  type Card as CardEntity,
  type Deck,
  type Note,
} from '@/data/schemas/decks';
import type { AppEvent } from '@/data/schemas/events';
import { topicTaxonomy } from '@/demo/content';
import { deckIds } from '@/demo/content/deckEntities';
import { deckChain, deckPath, selectionUnitId } from '@/engines/deckTree';
import { suspendedCardIds } from '@/engines/suspension';
import { deckBranch } from '../decks/deckBranch';
import { followedDeckIds } from '../decks/followed';
import { CONTAINER_DECKS } from '../decks/topicPaths';
import { useDeckCatalog } from '../decks/useDeckCatalog';
import type { ReadySession } from '../shared/RequireSession';
import { useUserEvents } from '../shared/useUserEvents';
import { cardMatches, type ReviewSelection } from './selection';
import { errorsFirst, topicFromTags } from './study';

/** Rama de la taxonomía a la que pertenece cada tema, para la etiqueta de las tarjetas de Mis errores */
const BRANCH_OF_TOPIC = new Map(
  topicTaxonomy.branches.flatMap((branch) =>
    branch.topics.map((topic) => [topic.key, branch.key] as const),
  ),
);

export interface ReviewSource {
  events: AppEvent[];
  content: { decks: Deck[]; cards: CardEntity[]; notes: Note[] };
  /** Subespecialidad y rama de cada nota precargada, por su ID */
  catalogNotes: {
    topic: ReadonlyMap<string, string | null>;
    branch: ReadonlyMap<string, string>;
  };
}

/** Lo guardado en este dispositivo, o undefined mientras se lee */
export function useReviewSource(session: ReadySession): ReviewSource | undefined {
  const api = useDataApi();
  const events = useUserEvents(session.user.id);
  const content = useLiveData(async () => {
    const [decks, cards, notes] = await Promise.all([
      api.repos.decks.list(),
      api.repos.cards.list(),
      api.repos.notes.list(),
    ]);
    return { decks, cards, notes };
  }, [api.repos]);
  const catalog = useDeckCatalog();
  // Subespecialidad y rama de cada nota precargada, por su ID. Se calculan una sola vez por catálogo,
  // porque el ID estable de cada nota cuesta y esta pantalla vuelve a pintarse con cada evento de
  // la sesión (perf.spec, 14.4). La rama es la de la nota o la del mazo cuando no la trae, como Urgencias
  const catalogNotes = useMemo(() => {
    const topic = new Map<string, string | null>();
    const branch = new Map<string, string>();
    for (const file of catalog ?? []) {
      const fallback = deckBranch(file);
      for (const note of file.notes) {
        const id = deckIds.note(note.key);
        topic.set(id, note.topic);
        branch.set(id, note.branch ?? fallback);
      }
    }
    return { topic, branch };
  }, [catalog]);
  if (events === undefined || content === undefined || catalog === undefined) return undefined;
  return { events, content, catalogNotes };
}

/** Lo que sale de los mazos y las tarjetas, sin nada de la pantalla */
export function useReviewCards(
  session: ReadySession,
  { events, content, catalogNotes }: ReviewSource,
) {
  const { decks, notes } = content;
  const followed = useMemo(() => followedDeckIds(session, decks), [session, decks]);
  const noteById = useMemo(() => new Map(notes.map((note) => [note.id, note])), [notes]);
  // Las suspendidas no entran al repaso, pero siguen en el mazo y en Buscar tarjetas (D-085). El texto con sus IDs
  // solo cambia al suspender o reanudar, no con cada evento
  const suspendedKey = [...suspendedCardIds(events)].join(' ');
  const suspended = useMemo(() => new Set(suspendedKey.split(' ')), [suspendedKey]);
  const cards = useMemo(
    () =>
      errorsFirst(
        content.cards.filter((card) => followed.has(card.deckId) && !suspended.has(card.id)),
        noteById,
      ),
    [content.cards, followed, suspended, noteById],
  );
  // Se elige y se cuenta por unidad, la rama de un mazo precargado o un mazo propio, y no por cada
  // materia (D-085). Cada tarjeta dice en qué mazo y materia está
  const units = useMemo(
    () => new Map(decks.map((deck) => [deck.id, selectionUnitId(decks, deck.id, CONTAINER_DECKS)])),
    [decks],
  );
  const unitOf = useCallback(
    (deckId: string) => units.get(deckId) ?? selectionUnitId(decks, deckId, CONTAINER_DECKS),
    [units, decks],
  );
  const deckNames = useMemo(
    () => new Map(decks.map((deck) => [deck.id, deckPath(decks, deck.id).slice(-2).join(' › ')])),
    [decks],
  );
  const editableDecks = useMemo(
    () =>
      new Map(
        decks
          .filter((deck) => isEditableDeck(deck, session.user.id))
          .map((deck) => [deck.id, deck]),
      ),
    [decks, session.user.id],
  );
  // Subespecialidad de cada tarjeta. Las de mazos precargados la traen en su nota y las de
  // preguntas falladas en una etiqueta
  const topicOfCard = useMemo(
    () =>
      new Map(
        cards.map((card) => [
          card.id,
          catalogNotes.topic.get(card.noteId) ?? topicFromTags(noteById.get(card.noteId)?.tags),
        ]),
      ),
    [cards, catalogNotes, noteById],
  );
  // Rama para la etiqueta de la tarjeta. Las de Mis errores la sacan del tema de su etiqueta. Una
  // tarjeta propia sin rama conocida no lleva etiqueta, nunca una inventada
  const branchOfCard = useMemo(
    () =>
      new Map(
        cards.map((card) => {
          const topic = topicOfCard.get(card.id) ?? null;
          return [
            card.id,
            // Las ramas son del ENARM, en pregrado ninguna tarjeta las lleva
            isPregradoBuild()
              ? null
              : (catalogNotes.branch.get(card.noteId) ??
                (topic ? (BRANCH_OF_TOPIC.get(topic) ?? null) : null)),
          ];
        }),
      ),
    [cards, catalogNotes, topicOfCard],
  );
  // El mazo con todo lo que lo contiene, del primer nivel hacia abajo. Se calcula una vez por mazo y no por tarjeta
  const chains = useMemo(
    () => new Map(decks.map((deck) => [deck.id, deckChain(decks, deck.id).map(({ id }) => id)])),
    [decks],
  );
  // Se puede elegir la unidad completa o un mazo de más abajo, como un solo curso o una sola clase
  const inSelection = useCallback(
    (card: CardEntity, candidate: ReviewSelection) => {
      const picked = chains.get(card.deckId)?.find((id) => candidate.decks.has(id));
      return cardMatches(
        { deckId: picked ?? unitOf(card.deckId) },
        topicOfCard.get(card.id) ?? null,
        candidate,
      );
    },
    [chains, unitOf, topicOfCard],
  );
  return {
    followed,
    noteById,
    suspended,
    /** Las que entran al repaso, primero las de preguntas falladas */
    cards,
    unitOf,
    deckNames,
    editableDecks,
    topicOfCard,
    branchOfCard,
    inSelection,
  };
}
