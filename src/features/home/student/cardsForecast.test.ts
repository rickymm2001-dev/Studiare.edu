import { describe, expect, it } from 'vitest';
import { makeUser, newId } from '@/data/testing/fixtures';
import { addDays, studyDayOf } from '@/engines/studyDay';
import { event, minute, state } from '../../tutor/testing/fixtures';
import { cardsDueToday, cardsForecast } from './cardsForecast';

const user = makeUser({ timeZone: 'America/Merida' });
const session = { user, settings: user.settings };
const NOW = new Date(minute(120));

function reviewed(cardId: string, dueMinutes: number) {
  return event(
    'card_reviewed',
    {
      cardId,
      deckId: newId(),
      source: 'card',
      rating: 'good',
      confidence: null,
      msToReveal: 2000,
      msToRate: 1500,
      stateBefore: null,
      stateAfter: state({ due: new Date(minute(dueMinutes)).toISOString() }),
    },
    // Tres días antes, para que el repaso no entierre las notas de hoy
    minute(-4300),
  );
}

describe('pronóstico de tarjetas de Inicio', () => {
  it('cuenta lo programado, lo de hoy y lo de mañana, sin las suspendidas ni las inactivas', () => {
    const cards = Array.from({ length: 5 }, () => ({ id: newId(), noteId: newId() }));
    const [a, b, c, d, e] = cards;
    if (!a || !b || !c || !d || !e) throw new Error('fixture');
    const events = [
      reviewed(a.id, 60), // vencida hoy
      reviewed(b.id, 60 * 24 + 120), // vence mañana
      reviewed(c.id, 60 * 24 * 10), // lejos
      reviewed(d.id, 60), // suspendida
      reviewed(e.id, 60), // de un mazo que no sigue
      event('cards_suspended', { cardIds: [d.id], reason: 'manual' }, minute(11)),
    ];
    const active = new Set([a.id, b.id, c.id, d.id]);
    const result = cardsForecast({ cards, activeCardIds: active, events, session, now: NOW });
    expect(result.scheduled).toBe(3);
    expect(result.dueToday).toBe(1);
    expect(result.dueTomorrow).toBe(2);
    // Por día, lo de hoy y lo programado, sin la suspendida ni la inactiva
    expect(Object.values(result.byDay)).toEqual(expect.arrayContaining([1, 1, 1]));
    expect(Object.values(result.byDay).reduce((sum, count) => sum + count, 0)).toBe(3);
    expect(result.byDay[studyDayOf(NOW, user.timeZone)]).toBe(1);
    expect(result.learningToday).toBe(0);
  });

  it('una estudiada hoy que vence hoy mismo se programa para mañana, que es cuando Repasar la da', () => {
    const card = { id: newId(), noteId: newId() };
    const base = reviewed(card.id, 130);
    if (base.type !== 'card_reviewed') throw new Error('fixture');
    const today = studyDayOf(NOW, user.timeZone);
    const result = cardsForecast({
      cards: [card],
      activeCardIds: new Set([card.id]),
      events: [{ ...base, at: new Date(minute(119)).toISOString() }],
      session,
      now: NOW,
    });
    expect(result.dueToday).toBe(0);
    expect(result.byDay).toEqual({ [addDays(today, 1)]: 1 });
  });

  it('separa las que se están aprendiendo, sin pasar de lo que toca hoy', () => {
    const card = { id: newId(), noteId: newId() };
    const base = reviewed(card.id, 60);
    if (base.type !== 'card_reviewed') throw new Error('fixture');
    const events = [
      {
        ...base,
        payload: {
          ...base.payload,
          stateAfter: { ...base.payload.stateAfter, state: 'relearning' as const },
        },
      },
    ];
    const input = { cards: [card], activeCardIds: new Set([card.id]), session, now: NOW };
    expect(cardsForecast({ ...input, events })).toMatchObject({ dueToday: 1, learningToday: 1 });
  });

  it('sin tarjetas estudiadas no hay nada programado ni vencido, y la tarjeta nueva sí cuenta para hoy', () => {
    const cards = [{ id: newId(), noteId: newId() }];
    const result = cardsForecast({
      cards,
      activeCardIds: new Set(cards.map((card) => card.id)),
      events: [],
      session,
      now: NOW,
    });
    expect(result).toEqual({
      scheduled: 0,
      dueToday: 0,
      dueTomorrow: 0,
      newToday: 1,
      learningToday: 0,
      byDay: {},
    });
    // Con una tarjeta nueva esperando, el Inicio ya no dice que vas al día
    expect(cardsDueToday(result, 0)).toBe(1);
  });

  it('las nuevas de hoy respetan el tope diario del alumno', () => {
    const cards = Array.from({ length: 6 }, () => ({ id: newId(), noteId: newId() }));
    const capped = makeUser({ timeZone: 'America/Merida' });
    const limited = {
      user: capped,
      settings: { ...capped.settings, newCardsPerDay: 2, unlimitedNewCards: false },
    };
    const result = cardsForecast({
      cards,
      activeCardIds: new Set(cards.map((card) => card.id)),
      events: [],
      session: limited,
      now: NOW,
    });
    expect(result.newToday).toBe(2);
    expect(cardsDueToday(result, 0)).toBe(2);
  });

  it('tocan hoy los repasos pendientes más las nuevas, y sin pronóstico vale el conteo de la bitácora', () => {
    expect(cardsDueToday({ dueToday: 3, newToday: 4 }, 99)).toBe(7);
    expect(cardsDueToday({ dueToday: 0, newToday: 0 }, 99)).toBe(0);
    expect(cardsDueToday(null, 6)).toBe(6);
  });
});
