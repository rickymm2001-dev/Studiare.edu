import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '@/config/thresholds';
import { createEvent } from '@/data/events/createEvent';
import type { AppEvent } from '@/data/schemas/events';
import { newId } from '@/data/testing/fixtures';
import { newCardsStudiedToday } from './dailyPlan';
import { errorMotives } from './errorCauses';
import { buildInsightInput } from './insightFacts';
import { retentionByWeek } from './keyIndicators';
import { monthlyReviewLoad } from './monthlyLoad';
import { progressSummary } from './progressSummary';
import { effectiveEvents } from './reviewUndo';
import { dayTotals } from './rewards';
import { buildStudentModel } from './studentModel';
import { pulseInputFromEvents } from './studyPulse';

const USER = newId();
const OTHER = newId();
const TZ = 'America/Merida';
const TODAY = '2026-10-08';
const at = (minute: number, day = TODAY) =>
  new Date(Date.parse(`${day}T16:00:00.000Z`) + minute * 60_000);
const ctx = (minute: number, userId = USER, day = TODAY) => ({
  userId,
  tz: TZ,
  sessionId: null,
  clock: { now: () => at(minute, day) },
});

const review = (minute: number, options: { cardId?: string; userId?: string } = {}) =>
  createEvent(
    'card_reviewed',
    {
      cardId: options.cardId ?? newId(),
      deckId: newId(),
      source: 'card',
      rating: 'good',
      confidence: null,
      msToReveal: 4000,
      msToRate: 2000,
      stateBefore: null,
      stateAfter: {
        due: at(0, '2026-10-20').toISOString(),
        stability: 5,
        difficulty: 5,
        scheduledDays: 12,
        learningSteps: 0,
        reps: 1,
        lapses: 0,
        state: 'review',
        lastReview: at(minute).toISOString(),
      },
    },
    ctx(minute, options.userId),
  );
const undo = (undoes: string, minute = 5, userId = USER, day = TODAY) =>
  createEvent('card_review_undone', { cardId: newId(), undoes }, ctx(minute, userId, day));
const xp = (sourceEventId: string | null, minute = 1) =>
  createEvent('xp_awarded', { amount: 5, reason: 'card_review', sourceEventId }, ctx(minute));
const answer = (minute: number) =>
  createEvent(
    'question_answered',
    {
      questionVersionId: newId(),
      optionVersionId: newId(),
      correct: true,
      confidence: null,
      msToAnswer: 30_000,
      changeCount: 0,
      highlightEnabled: false,
    },
    ctx(minute),
  );

const ids = (events: readonly AppEvent[]) => events.map((event) => event.id);

describe('effectiveEvents', () => {
  it('quita el repaso deshecho y su XP, y deja lo demás en su orden', () => {
    const [first, second] = [review(0), review(2)];
    const [firstXp, secondXp, goal] = [xp(first.id), xp(second.id, 3), xp(null, 4)];
    const mark = undo(second.id);
    const events = [first, firstXp, second, secondXp, goal, mark];
    expect(ids(effectiveEvents(events))).toEqual(ids([first, firstXp, goal, mark]));
  });

  it('sin nada deshecho devuelve la misma lista', () => {
    const events = [review(0), review(1)];
    expect(effectiveEvents(events)).toBe(events);
    // Un deshacer que no encuentra su repaso tampoco quita nada
    const lonely = [review(0), undo(newId())];
    expect(effectiveEvents(lonely)).toBe(lonely);
  });

  it('deshacer dos veces quita uno solo, y pasar dos veces por aquí da lo mismo', () => {
    const [kept, gone] = [review(0), review(1)];
    const once = effectiveEvents([kept, gone, undo(gone.id), undo(gone.id, 6)]);
    expect(once.filter((event) => event.type === 'card_reviewed')).toEqual([kept]);
    expect(effectiveEvents(once)).toBe(once);
  });

  it('no importa si el deshacer llega antes que su repaso ni qué fecha trae', () => {
    const gone = review(3);
    const mark = undo(gone.id, 0, USER, '2026-09-01');
    expect(effectiveEvents([mark, gone])).toEqual([mark]);
  });

  it('nadie deshace el repaso de otra cuenta', () => {
    const mine = review(0);
    const events = [mine, undo(mine.id, 5, OTHER)];
    expect(effectiveEvents(events)).toBe(events);
  });

  it('solo se deshacen repasos, nunca la respuesta a una pregunta ni su XP', () => {
    const answered = answer(0);
    const events = [answered, xp(answered.id), undo(answered.id)];
    expect(effectiveEvents(events)).toBe(events);
  });
});

/**
 * Cada motor que lee repasos da con el repaso deshecho lo mismo que si nunca hubiera existido. Si alguno deja de pasar
 * por effectiveEvents, su renglón falla
 */
describe('los motores no cuentan un repaso deshecho', () => {
  const cardId = newId();
  const kept = review(0);
  const gone = review(10, { cardId });
  const clean: AppEvent[] = [kept, xp(kept.id)];
  const withUndone: AppEvent[] = [...clean, gone, xp(gone.id, 11), undo(gone.id, 12)];
  const untouched: AppEvent[] = [...clean, gone, xp(gone.id, 11)];

  const engines: [string, (events: readonly AppEvent[]) => unknown][] = [
    ['dailyPlan', (events) => newCardsStudiedToday(events, TODAY)],
    ['keyIndicators', (events) => retentionByWeek({ events, timeZone: TZ, today: TODAY })],
    [
      'monthlyLoad',
      (events) =>
        monthlyReviewLoad({ events, timeZone: TZ, today: TODAY, monthsBack: 1, monthsAhead: 1 }),
    ],
    ['progressSummary', (events) => progressSummary({ events, timeZone: TZ, today: TODAY })],
    ['rewards', (events) => dayTotals(events)],
    ['studyPulse', (events) => pulseInputFromEvents({ events, timeZone: TZ, today: TODAY })],
    [
      'insightFacts',
      (events) =>
        buildInsightInput({
          events,
          bank: { questions: new Map(), options: new Map(), cases: new Map() },
          timeZone: TZ,
          today: TODAY,
          desiredRetention: 0.9,
          thresholds: DEFAULT_THRESHOLDS,
        }).reviews,
    ],
    [
      'studentModel',
      (events) =>
        buildStudentModel({
          events,
          bank: { questions: new Map(), options: new Map(), cases: new Map() },
          taxonomy: { branches: [], topics: [] } as never,
          thresholds: DEFAULT_THRESHOLDS,
          timeZone: TZ,
          now: at(30),
        } as never).model.reviewLoad,
    ],
    [
      // El motivo de una tarjeta se ata a su último intento. El deshecho ya no es un intento
      'errorCauses',
      (events) =>
        errorMotives([
          ...events,
          createEvent(
            'cause_reported',
            { targetKind: 'card', targetId: cardId, cause: 'knowledge' },
            { ...ctx(20), newId: () => '01K70000000000000000000000' },
          ),
        ]),
    ],
  ];

  it.each(engines)('%s', (_name, read) => {
    expect(read(withUndone)).toEqual(read(clean));
    // El repaso sí se contaba, así que la prueba de arriba dice algo
    expect(read(untouched)).not.toEqual(read(clean));
  });
});
