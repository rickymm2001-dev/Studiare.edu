import { describe, expect, it } from 'vitest';
import type { FsrsCardState } from '@/data/schemas/common';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { returningToday, returningWords } from './returningToday';

const timeZone = 'America/Mexico_City';
/** El mediodía del 15 de enero en la Ciudad de México */
const now = new Date('2027-01-15T18:00:00Z');
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000).toISOString();
const DAY = 24 * 60;

const state = (due: number, lastReview: number | null, patch: Partial<FsrsCardState> = {}) => ({
  due: at(due),
  stability: 2,
  difficulty: 5,
  scheduledDays: 0,
  learningSteps: 1,
  reps: 1,
  lapses: 0,
  state: 'learning' as const,
  lastReview: lastReview === null ? null : at(lastReview),
  ...patch,
});

const returning = (states: Record<string, FsrsCardState>, ids = Object.keys(states)) =>
  returningToday({
    cards: ids.map((id) => ({ id })),
    states: new Map(Object.entries(states)),
    timeZone,
    now,
  }).map((card) => card.cardId);

describe('las que regresan hoy', () => {
  it('son las calificadas hoy que vuelven a tocar hoy, de la más próxima a la última', () => {
    expect(
      returning({
        enUnaHora: state(60, -5),
        yaRegreso: state(-2, -12),
        enDiez: state(10, 0),
        manana: state(DAY, -5),
        // Vencía hoy y su hermana salió en su lugar. Esa se queda para mañana, no regresa
        deAyer: state(-30, -DAY),
        nueva: state(0, null, { state: 'new' }),
      }),
    ).toEqual(['yaRegreso', 'enDiez', 'enUnaHora']);
  });

  it('las suspendidas no cuentan, porque no vienen en la lista', () => {
    expect(returning({ activa: state(10, 0), suspendida: state(10, 0) }, ['activa'])).toEqual([
      'activa',
    ]);
  });

  it('pasado el corte de las 4 de la mañana ya es otro día', () => {
    // Las 3:55 de la mañana. En diez minutos empieza el día siguiente
    const late = new Date('2027-01-15T09:55:00Z');
    const due = (minutes: number) => new Date(late.getTime() + minutes * 60_000).toISOString();
    const cards = returningToday({
      cards: [{ id: 'antes' }, { id: 'despues' }],
      states: new Map([
        ['antes', { ...state(0, 0), due: due(4), lastReview: due(-1) }],
        ['despues', { ...state(0, 0), due: due(10), lastReview: due(-1) }],
      ]),
      timeZone,
      now: late,
    });
    expect(cards.map((card) => card.cardId)).toEqual(['antes']);
  });
});

describe('cómo se dice', () => {
  const text = reviewStudyText.returning;
  it('mientras faltan, cuántas y en cuánto', () => {
    expect(returningWords({ ready: [], later: 3, next: '10 min' })).toEqual({
      title: text.waitingTitle(3),
      body: text.waitingBody(3, '10 min'),
    });
  });
  it('con algunas listas y otras en camino dice las dos cosas', () => {
    expect(returningWords({ ready: ['a', 'b'], later: 1, next: '5 min' })).toEqual({
      title: 'Ya regresaron 2 tarjetas',
      body: 'La otra regresa en 5 min.',
    });
  });
  it('sin ninguna no dice nada, y la pantalla manda a mañana', () => {
    expect(returningWords({ ready: [], later: 0, next: null })).toBeNull();
  });
});
