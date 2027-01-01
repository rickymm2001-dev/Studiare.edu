import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '@/config/thresholds';
import { createEvent } from '@/data/events/createEvent';
import type { FsrsCardState } from '@/data/schemas/common';
import { newId } from '@/data/testing/fixtures';
import {
  arrivesDaily,
  buildDeckStateQueue,
  chosenDeckStates,
  decksMovedWith,
  resolveDeckStates,
  type DeckState,
} from './deckState';
import { buildDailyQueue, type SchedulerConfig } from './fsrs';

const NOW = new Date('2026-10-08T16:00:00.000Z');
const USER = newId();
const deck = (id: string, parentId: string | null = null) => ({ id, name: id, parentId });
/** Un curso con dos clases, y un mazo suelto */
const DECKS = [deck('curso'), deck('clase-a', 'curso'), deck('clase-b', 'curso'), deck('suelto')];
const changed = (deckIds: string[], state: DeckState) =>
  createEvent('deck_state_changed', { deckIds, state }, { userId: USER, tz: 'America/Merida' });
const resolve = (chosen: Record<string, DeckState>) =>
  Object.fromEntries(resolveDeckStates(DECKS, new Map(Object.entries(chosen))));

describe('el estado de un mazo', () => {
  it('manda el último evento de cada mazo', () => {
    const [a, b] = [newId(), newId()];
    const chosen = chosenDeckStates([
      changed([a, b], 'paused'),
      changed([a], 'maintenance'),
      changed([b], 'active'),
    ]);
    expect([...chosen]).toEqual([
      [a, 'maintenance'],
      [b, 'active'],
    ]);
  });

  it('sin eventos todos son activos', () => {
    expect(resolve({})).toEqual({
      curso: 'active',
      'clase-a': 'active',
      'clase-b': 'active',
      suelto: 'active',
    });
  });

  it('una clase sin estado propio sigue a su curso, y la que tiene el suyo lo conserva', () => {
    expect(resolve({ curso: 'paused', 'clase-b': 'low' })).toEqual({
      curso: 'paused',
      'clase-a': 'paused',
      'clase-b': 'low',
      suelto: 'active',
    });
  });

  it('un ciclo de mazos no se queda dando vueltas', () => {
    const loop = [deck('x', 'y'), deck('y', 'x')];
    expect([...resolveDeckStates(loop, new Map([['otro', 'paused']])).values()]).toEqual([
      'active',
      'active',
    ]);
  });

  it('mover un curso mueve sus clases que estaban igual, no las que ya eran de otro estado', () => {
    const states = resolveDeckStates(DECKS, new Map([['clase-b', 'low']]));
    expect(decksMovedWith(DECKS, 'curso', 'active', states)).toEqual(['curso', 'clase-a']);
    // Desde el grupo Sin prioridad, el renglón del curso solo lleva la clase que está ahí
    expect(decksMovedWith(DECKS, 'curso', 'low', states)).toEqual(['clase-b']);
  });

  it('qué llega solo con cada estado', () => {
    const of = (state: DeckState) => [arrivesDaily(state, true), arrivesDaily(state, false)];
    expect(of('active')).toEqual([true, true]);
    expect(of('maintenance')).toEqual([false, true]);
    expect(of('paused')).toEqual([false, false]);
    expect(of('low')).toEqual([true, true]);
  });
});

describe('la cola del día con estados', () => {
  const config = (limits: { reviewsPerDay?: number; newCardsPerDay?: number } = {}) =>
    ({
      desiredRetention: 0.9,
      timeZone: 'America/Merida',
      weekdayLoad: {},
      fuzz: false,
      thresholds: { ...DEFAULT_THRESHOLDS.fsrs, ...DEFAULT_THRESHOLDS.daily, ...limits },
    }) as unknown as SchedulerConfig;
  const due: FsrsCardState = {
    due: '2026-10-07T16:00:00.000Z',
    stability: 5,
    difficulty: 5,
    scheduledDays: 5,
    learningSteps: 0,
    reps: 2,
    lapses: 0,
    state: 'review',
    lastReview: '2026-10-02T16:00:00.000Z',
  };
  const card = (cardId: string, deckId: string, state: FsrsCardState | null, noteId = cardId) => ({
    cardId,
    noteId,
    deckId,
    state,
  });
  const cards = [
    card('activo-nueva', 'activo', null),
    card('activo-vencida', 'activo', due),
    card('mantiene-nueva', 'mantiene', null),
    card('mantiene-vencida', 'mantiene', due),
    card('pausa-nueva', 'pausa', null),
    card('pausa-vencida', 'pausa', due),
    card('sin-nueva', 'sin', null),
    card('sin-vencida', 'sin', due),
  ];
  const states = new Map<string, DeckState>([
    ['activo', 'active'],
    ['mantiene', 'maintenance'],
    ['pausa', 'paused'],
    ['sin', 'low'],
  ]);
  const nothingYet = { newCount: 0, reviewCount: 0, noteIds: [] };
  const build = (
    limits: Parameters<typeof config>[0] = {},
    input: Partial<Parameters<typeof buildDeckStateQueue>[0]> = {},
  ) =>
    buildDeckStateQueue({
      cards,
      states,
      now: NOW,
      config: config(limits),
      reviewedToday: nothingYet,
      ...input,
    }).map((turn) => [
      turn.reviews.map(({ cardId }) => cardId),
      turn.newCards.map(({ cardId }) => cardId),
    ]);

  it('en pausa no llega nada, en mantenimiento no llegan nuevas y sin prioridad va al final', () => {
    expect(build()).toEqual([
      [['activo-vencida', 'mantiene-vencida'], ['activo-nueva']],
      [['sin-vencida'], ['sin-nueva']],
    ]);
  });

  it('sin prioridad solo usa lo que sobra del límite del día', () => {
    expect(build({ newCardsPerDay: 1, reviewsPerDay: 2 })).toEqual([
      [['activo-vencida', 'mantiene-vencida'], ['activo-nueva']],
      [[], []],
    ]);
    expect(
      build(
        { newCardsPerDay: 2, reviewsPerDay: 3 },
        { reviewedToday: { newCount: 1, reviewCount: 1, noteIds: [] } },
      )[1],
    ).toEqual([[], []]);
  });

  it('una nota que ya salió en la primera tanda no regresa en la segunda', () => {
    const shared = [card('a', 'activo', null, 'nota'), card('b', 'sin', null, 'nota')];
    expect(build({}, { cards: shared })).toEqual([
      [[], ['a']],
      [[], []],
    ]);
  });

  it('con todos los mazos activos es la misma cola de siempre', () => {
    const usual = buildDailyQueue({ cards, now: NOW, config: config(), reviewedToday: nothingYet });
    expect(build({}, { states: new Map() })).toEqual([
      [usual.reviews.map(({ cardId }) => cardId), usual.newCards.map(({ cardId }) => cardId)],
    ]);
  });
});
