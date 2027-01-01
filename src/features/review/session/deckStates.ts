// El estado de los mazos del alumno, activo, en mantenimiento, en pausa o sin prioridad, y qué tarjetas pueden llegarle solas
// con él. Va aparte de la cola (studyQueue.ts) para que lo lea también quien solo cuenta la carga, sin traerse lo demás
import { isFeatureEnabled } from '@/config/featureFlags';
import type { FsrsCardState } from '@/data/schemas/common';
import type { Deck } from '@/data/schemas/decks';
import type { AppEvent } from '@/data/schemas/events';
import { counterKindOf } from '@/engines/counters';
import {
  arrivesDaily,
  chosenDeckStates,
  resolveDeckStates,
  type DeckState,
} from '@/engines/deckState';

/**
 * El estado se cambia en la pantalla unida, así que pide las dos banderas. Sin esa pantalla un mazo en pausa se quedaría así
 * sin manera de regresarlo
 */
export const deckStatesEnabled = (): boolean =>
  isFeatureEnabled('studyHub') && isFeatureEnabled('reviewEventsV2');

const ALL_ACTIVE: ReadonlyMap<string, DeckState> = new Map();

/** El estado de cada mazo. Vacío, que es todos activos, mientras no se puedan cambiar */
export function deckStatesOf(
  decks: readonly Deck[],
  events: readonly AppEvent[],
): ReadonlyMap<string, DeckState> {
  return deckStatesEnabled() ? resolveDeckStates(decks, chosenDeckStates(events)) : ALL_ACTIVE;
}

/**
 * Las que pueden llegar solas en el repaso del día. Un mazo en pausa no da ninguna y uno en mantenimiento no da nuevas.
 * states es el último estado de cada tarjeta, como lo da latestCardStates
 */
export function arrivingCards<T extends { id: string; deckId: string }>(
  cards: readonly T[],
  deckStates: ReadonlyMap<string, DeckState>,
  states: ReadonlyMap<string, FsrsCardState>,
): T[] {
  return cards.filter((card) =>
    arrivesDaily(
      deckStates.get(card.deckId) ?? 'active',
      counterKindOf(states.get(card.id) ?? null) === 'new',
    ),
  );
}
