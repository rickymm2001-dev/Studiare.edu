// Estado de los mazos. Activo llega completo, en mantenimiento solo llegan repasos, en pausa no llega nada y sin prioridad
// llega al final. Entradas, la bitácora en orden de tiempo y los mazos. Salidas, el estado de cada mazo y la cola del día
// con esa regla.
// Método
//   - Manda el último deck_state_changed de cada mazo, igual que al suspender tarjetas (suspension.ts)
//   - Un mazo sin estado propio toma el del mazo que lo contiene, así una clase nueva de un curso en pausa no llega sola. Sin
//     ninguno es activo
//   - Los mazos sin prioridad entran después de los demás y solo con lo que sobra del límite del día
//   - Estudiar un mazo completo no pasa por aquí. Es algo que el alumno pide, y trae todas sus tarjetas en cualquier estado
import type { AppEvent, EventPayload } from '@/data/schemas/events';
import { descendantIds, type DeckLike } from './deckTree';
import { buildDailyQueue, type QueueCard, type ReviewedToday, type SchedulerConfig } from './fsrs';

export type DeckState = EventPayload<'deck_state_changed'>['state'];

/** En el orden en que se muestran */
export const DECK_STATES: readonly DeckState[] = ['active', 'maintenance', 'paused', 'low'];

/** Lo último que eligió el alumno en cada mazo. Los que nunca cambió no salen */
export function chosenDeckStates(events: readonly AppEvent[]): Map<string, DeckState> {
  const chosen = new Map<string, DeckState>();
  for (const event of events) {
    if (event.type !== 'deck_state_changed') continue;
    for (const id of event.payload.deckIds) chosen.set(id, event.payload.state);
  }
  return chosen;
}

/** El estado de cada mazo, el suyo o el del mazo más cercano que lo contiene */
export function resolveDeckStates(
  decks: readonly DeckLike[],
  chosen: ReadonlyMap<string, DeckState>,
): Map<string, DeckState> {
  const byId = new Map(decks.map((deck) => [deck.id, deck]));
  const nearest = (deck: DeckLike): DeckState => {
    // seen corta un ciclo de mazos, igual que en deckTree
    const seen = new Set<string>();
    let current: DeckLike | undefined = deck;
    while (current && !seen.has(current.id)) {
      const own = chosen.get(current.id);
      if (own !== undefined) return own;
      seen.add(current.id);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return 'active';
  };
  return new Map(decks.map((deck) => [deck.id, nearest(deck)]));
}

/** Si una tarjeta de un mazo en ese estado puede llegar sola en el repaso del día */
export function arrivesDaily(state: DeckState, isNew: boolean): boolean {
  if (state === 'paused') return false;
  return state !== 'maintenance' || !isNew;
}

/**
 * Los mazos que cambian al mover ese, que son él y los de adentro que están en el mismo estado. Los que el alumno ya había
 * puesto en otro se quedan como están
 */
export function decksMovedWith(
  decks: readonly DeckLike[],
  deckId: string,
  from: DeckState,
  states: ReadonlyMap<string, DeckState>,
): string[] {
  return [...descendantIds(decks, deckId)].filter((id) => (states.get(id) ?? 'active') === from);
}

export interface DeckQueueCard extends QueueCard {
  deckId: string;
}

const isNewCard = (card: QueueCard) => card.state === null || card.state.state === 'new';

/**
 * La cola del día en tandas. Primero la de los mazos activos y en mantenimiento, y al final la de los que no tienen
 * prioridad, con lo que quedó del límite y sin las notas que ya salieron en la primera
 */
export function buildDeckStateQueue(input: {
  cards: readonly DeckQueueCard[];
  states: ReadonlyMap<string, DeckState>;
  now: Date;
  config: SchedulerConfig;
  reviewedToday: ReviewedToday;
}): { reviews: QueueCard[]; newCards: QueueCard[] }[] {
  const { now, config } = input;
  const stateOf = (card: DeckQueueCard) => input.states.get(card.deckId) ?? 'active';
  const daily = input.cards.filter((card) => arrivesDaily(stateOf(card), isNewCard(card)));
  const first = buildDailyQueue({
    cards: daily.filter((card) => stateOf(card) !== 'low'),
    now,
    config,
    reviewedToday: input.reviewedToday,
  });
  const low = daily.filter((card) => stateOf(card) === 'low');
  if (low.length === 0) return [first];
  const last = buildDailyQueue({
    cards: low,
    now,
    config,
    reviewedToday: {
      newCount: input.reviewedToday.newCount + first.newCards.length,
      reviewCount: input.reviewedToday.reviewCount + first.reviews.length,
      noteIds: [
        ...input.reviewedToday.noteIds,
        ...first.reviews.map((card) => card.noteId),
        ...first.newCards.map((card) => card.noteId),
      ],
    },
  });
  return [first, last];
}
