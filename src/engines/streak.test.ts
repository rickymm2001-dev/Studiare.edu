// Qué cuenta para la racha en pregrado. Repasar tarjetas, ver una clase o enviar un cuestionario
import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '@/config/thresholds';
import {
  computeStreak,
  dayCounts,
  dayReasons,
  studySignalsByDay,
  type DayActivity,
  type StreakGoal,
  type StudySignals,
} from './streak';
import { addDays } from './studyDay';

const thresholds = DEFAULT_THRESHOLDS.streak;
const goal: StreakGoal = { metric: 'cards', value: 20 };
const START = '2027-01-11';
const day = (offset: number) => addDays(START, offset);

const cards = (count: number): DayActivity => ({ cards: count, questions: 0, focusMinutes: 0 });
const lesson: StudySignals = { lesson: true, quiz: false };
const quiz: StudySignals = { lesson: false, quiz: true };

describe('qué cuenta un día', () => {
  it('con la regla de la meta solo cuenta cumplir la meta diaria', () => {
    expect(dayCounts(cards(20), undefined, goal)).toBe(true);
    expect(dayCounts(cards(5), undefined, goal)).toBe(false);
    // Una clase o un cuestionario no cuentan con esta regla
    expect(dayCounts(cards(0), lesson, goal, 'goal')).toBe(false);
    expect(dayCounts(undefined, quiz, goal, 'goal')).toBe(false);
  });

  it('en pregrado cuenta repasar tarjetas, ver una clase o enviar un cuestionario', () => {
    expect(dayCounts(cards(1), undefined, goal, 'anyStudy')).toBe(true);
    expect(dayCounts(undefined, lesson, goal, 'anyStudy')).toBe(true);
    expect(dayCounts(cards(0), quiz, goal, 'anyStudy')).toBe(true);
    // Sin ninguna de las tres no cuenta
    expect(dayCounts(cards(0), { lesson: false, quiz: false }, goal, 'anyStudy')).toBe(false);
    expect(dayCounts(undefined, undefined, goal, 'anyStudy')).toBe(false);
  });

  it('en pregrado cumplir una meta que no es de tarjetas sigue contando', () => {
    const minutes: StreakGoal = { metric: 'focusMinutes', value: 25 };
    const studied: DayActivity = { cards: 0, questions: 0, focusMinutes: 30 };
    expect(dayCounts(studied, undefined, minutes, 'anyStudy')).toBe(true);
    expect(dayCounts({ ...studied, focusMinutes: 10 }, undefined, minutes, 'anyStudy')).toBe(false);
  });

  it('dice por qué contó el día', () => {
    expect(dayReasons(cards(3), lesson, goal)).toEqual({
      goal: false,
      cards: true,
      lesson: true,
      quiz: false,
    });
    expect(dayReasons(undefined, undefined, goal)).toEqual({
      goal: false,
      cards: false,
      lesson: false,
      quiz: false,
    });
  });
});

describe('la racha de pregrado', () => {
  it('une días de tarjetas, de clase y de cuestionario en una sola racha', () => {
    const state = computeStreak({
      activity: { [day(0)]: cards(4) },
      signals: { [day(1)]: lesson, [day(2)]: quiz },
      goal,
      today: day(2),
      thresholds,
      rule: 'anyStudy',
    });
    expect(state).toMatchObject({ current: 3, best: 3, todayMet: true });
  });

  it('un día sin ninguna de las tres rompe la racha', () => {
    const state = computeStreak({
      activity: { [day(0)]: cards(4), [day(1)]: cards(0) },
      signals: { [day(2)]: lesson },
      goal,
      today: day(2),
      thresholds,
      rule: 'anyStudy',
    });
    expect(state).toMatchObject({ current: 1, best: 1 });
    expect(state.closedDays).toEqual([
      { day: day(0), goalMet: true, freezeUsed: false },
      { day: day(1), goalMet: false, freezeUsed: false },
    ]);
  });

  it('una racha que empieza con una clase arranca en ese día, aunque no haya tarjetas', () => {
    const state = computeStreak({
      activity: {},
      signals: { [day(0)]: lesson, [day(1)]: lesson },
      goal,
      today: day(2),
      thresholds,
      rule: 'anyStudy',
    });
    // Hoy todavía no estudia. La racha sigue viva desde ayer
    expect(state).toMatchObject({ current: 2, best: 2, todayMet: false });
  });

  it('con la regla de la meta las clases y los cuestionarios no cambian nada', () => {
    const activity = { [day(0)]: cards(25), [day(1)]: cards(2) };
    const signals = { [day(1)]: lesson, [day(2)]: quiz };
    const plain = computeStreak({ activity, goal, today: day(2), thresholds });
    const withSignals = computeStreak({ activity, signals, goal, today: day(2), thresholds });
    expect(withSignals).toEqual(plain);
    expect(plain).toMatchObject({ current: 0, best: 1, todayMet: false });
  });

  it('las señales de días futuros no cuentan', () => {
    const state = computeStreak({
      activity: {},
      signals: { [day(5)]: lesson },
      goal,
      today: day(0),
      thresholds,
      rule: 'anyStudy',
    });
    expect(state).toMatchObject({ current: 0, best: 0, todayMet: false, closedDays: [] });
  });

  it('con la regla nueva ninguna racha baja respecto a la de la meta', () => {
    const activity = Object.fromEntries(
      [25, 3, 0, 20, 21, 1, 30].map((count, index) => [day(index), cards(count)]),
    );
    const before = computeStreak({ activity, goal, today: day(6), thresholds });
    const after = computeStreak({ activity, goal, today: day(6), thresholds, rule: 'anyStudy' });
    expect(after.current).toBeGreaterThanOrEqual(before.current);
    expect(after.best).toBeGreaterThanOrEqual(before.best);
  });
});

describe('marcas por día de estudio', () => {
  const zone = 'America/Merida';
  // Mérida va seis horas detrás de UTC todo el año
  const at = (iso: string) => Date.parse(iso);

  it('agrupa las marcas por día y junta clase y cuestionario del mismo día', () => {
    const days = studySignalsByDay(
      [
        { kind: 'lesson', at: at('2027-01-11T18:00:00Z') },
        { kind: 'quiz', at: at('2027-01-11T20:00:00Z') },
        { kind: 'quiz', at: at('2027-01-12T20:00:00Z') },
      ],
      zone,
    );
    expect(days).toEqual({
      '2027-01-11': { lesson: true, quiz: true },
      '2027-01-12': { lesson: false, quiz: true },
    });
  });

  it('antes de las 4 a. m. cuenta para el día anterior, igual que las tarjetas', () => {
    // Las 9 UTC son las 3 a. m. en Mérida
    const days = studySignalsByDay([{ kind: 'lesson', at: at('2027-01-12T09:00:00Z') }], zone);
    expect(Object.keys(days)).toEqual(['2027-01-11']);
  });

  it('ignora una marca con un momento roto', () => {
    expect(studySignalsByDay([{ kind: 'lesson', at: Number.NaN }], zone)).toEqual({});
  });
});
