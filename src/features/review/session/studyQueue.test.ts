// @vitest-environment jsdom
// La cola de Repasar con el estado de los mazos. Sin las banderas, o con todos activos, es la misma de siempre
import { afterEach, describe, expect, it } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import { DEFAULT_THRESHOLDS } from '@/config/thresholds';
import { createEvent } from '@/data/events/createEvent';
import type { Card, Deck } from '@/data/schemas/decks';
import { newId } from '@/data/testing/fixtures';
import type { DeckState } from '@/engines/deckState';
import type { SchedulerConfig } from '@/engines/fsrs';
import { buildQueue } from '../queue';
import { latestCardStates } from '../study';
import { arrivingCards, deckStatesOf } from './deckStates';
import { buildStudyQueue } from './studyQueue';

const TZ = 'America/Mexico_City';
const ctx = { userId: newId(), tz: TZ };
const DECKS = { a: newId(), b: newId(), c: newId() };
const deck = (id: string) => ({ id, name: id, parentId: null }) as unknown as Deck;
const card = (deckId: string) => ({ id: newId(), noteId: newId(), deckId }) as Card;

// De cada mazo una vencida y una nueva
const [dueA, newA] = [card(DECKS.a), card(DECKS.a)];
const [dueB, newB] = [card(DECKS.b), card(DECKS.b)];
const [dueC, newC] = [card(DECKS.c), card(DECKS.c)];
const CARDS = [dueA, newA, dueB, newB, dueC, newC];
const ids = (...cards: Card[]) => cards.map(({ id }) => id);

const DAY = 86_400_000;
const before = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const EVENTS = [dueA, dueB, dueC].map(({ id, deckId }) =>
  createEvent(
    'card_reviewed',
    {
      cardId: id,
      deckId,
      source: 'card',
      rating: 'good',
      confidence: null,
      msToReveal: 2000,
      msToRate: 1000,
      stateBefore: null,
      stateAfter: {
        due: before(2),
        stability: 3,
        difficulty: 5,
        scheduledDays: 3,
        learningSteps: 0,
        reps: 2,
        lapses: 0,
        state: 'review',
        lastReview: before(5),
      },
    },
    { ...ctx, clock: { now: () => new Date(before(5)) } },
  ),
);

const config: SchedulerConfig = {
  desiredRetention: 0.9,
  examDate: null,
  timeZone: TZ,
  thresholds: DEFAULT_THRESHOLDS.fsrs,
};

const queue = (
  deckStates: ReadonlyMap<string, DeckState>,
  mode: Parameters<typeof buildQueue>[0]['mode'] = 'today',
) => buildStudyQueue({ cards: CARDS, events: EVENTS, config, timeZone: TZ, mode, deckStates });

afterEach(() => {
  writeStoredFlags(null);
});

describe('la cola con el estado de los mazos', () => {
  it('con todos activos es la de siempre', () => {
    const plain = buildQueue({ cards: CARDS, events: EVENTS, config, timeZone: TZ, mode: 'today' });
    expect(queue(new Map())).toEqual(plain);
    expect(plain).toHaveLength(6);
  });

  it('en pausa no llega nada, en mantenimiento solo repasos, y sin prioridad va al final', () => {
    const states = new Map<string, DeckState>([
      [DECKS.a, 'low'],
      [DECKS.b, 'maintenance'],
    ]);
    const today = queue(states);
    expect(new Set(today.slice(0, 3))).toEqual(new Set(ids(dueB, dueC, newC)));
    expect(today.slice(3)).toEqual(ids(dueA, newA));
    expect(queue(new Map([[DECKS.a, 'paused']]), 'due')).not.toContain(dueA.id);
    expect(queue(states, 'new')).toEqual(ids(newC, newA));
  });

  it('estudiar un mazo completo no mira su estado', () => {
    const paused = new Map<string, DeckState>(Object.values(DECKS).map((d) => [d, 'paused']));
    expect(queue(paused)).toEqual([]);
    expect(queue(paused, 'topic')).toHaveLength(6);
  });

  it('para contar la carga quita las que no van a llegar', () => {
    const states = new Map<string, DeckState>([
      [DECKS.a, 'paused'],
      [DECKS.b, 'maintenance'],
    ]);
    const arriving = arrivingCards(CARDS, states, latestCardStates(EVENTS));
    expect(arriving).toEqual([dueB, dueC, newC]);
  });
});

describe('el estado guardado', () => {
  const decks = Object.values(DECKS).map(deck);
  const changed = [createEvent('deck_state_changed', { deckIds: [DECKS.a], state: 'paused' }, ctx)];

  it('no se usa mientras falte alguna de las dos banderas', () => {
    expect(deckStatesOf(decks, changed).size).toBe(0);
    writeStoredFlags({ reviewEventsV2: true });
    expect(deckStatesOf(decks, changed).size).toBe(0);
    writeStoredFlags({ studyHub: true, reviewEventsV2: false });
    expect(deckStatesOf(decks, changed).size).toBe(0);
  });

  it.runIf(isPregradoBuild())('con las dos prendidas dice cómo está cada mazo', () => {
    writeStoredFlags({ studyHub: true, reviewEventsV2: true });
    expect(deckStatesOf(decks, changed).get(DECKS.a)).toBe('paused');
    expect(deckStatesOf(decks, changed).get(DECKS.b) ?? 'active').toBe('active');
  });
});
