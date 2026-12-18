/**
 * Racha con días de gracia (9.4).
 *
 * Qué hace. Calcula la racha actual, el récord y los congeladores a partir de la actividad de cada
 * día de estudio. Un día cuenta si se cumple la meta mínima. Un día sin meta se cubre solo con un
 * congelador si hay uno guardado.
 * En pregrado (regla anyStudy) un día cuenta con cualquiera de tres cosas, repasar tarjetas, ver una
 * clase o enviar un cuestionario. Cumplir la meta diaria también sigue contando, así ninguna racha
 * que ya existía se rompe al cambiar de regla.
 * Entradas. Actividad por día de estudio (tarjetas, preguntas y minutos de enfoque), la meta y el
 * día de hoy. Los días cambian a las 4 a. m. de Mérida (motor studyDay). Con la regla anyStudy,
 * además las señales de cada día, si hubo clase vista y si hubo cuestionario enviado.
 * Salidas. Racha actual, récord, congeladores disponibles, días en que se usó uno, si hoy ya se
 * cumplió y el cierre de cada día pasado para los eventos streak_day_closed.
 * Método. Recorre los días desde el primero con actividad. Hoy solo suma si ya se cumplió la meta.
 * Si hoy no se ha cumplido todavía, la racha sigue viva desde ayer.
 * Umbrales. Un congelador por cada 7 días de racha, máximo 2 guardados (J).
 */
import type { Thresholds } from '@/config/thresholds';
import { addDays, daysBetween, studyDayOf } from './studyDay';

export interface DayActivity {
  cards: number;
  questions: number;
  focusMinutes: number;
}

export interface StreakGoal {
  metric: keyof DayActivity;
  value: number;
}

export interface ClosedDay {
  day: string;
  goalMet: boolean;
  freezeUsed: boolean;
}

export interface StreakState {
  current: number;
  best: number;
  freezesAvailable: number;
  freezeDays: string[];
  todayMet: boolean;
  closedDays: ClosedDay[];
}

export function goalMet(activity: DayActivity | undefined, goal: StreakGoal): boolean {
  return activity !== undefined && activity[goal.metric] >= goal.value;
}

/**
 * Qué hace que un día cuente. goal es solo la meta diaria. anyStudy es la de pregrado, donde además
 * cuenta repasar tarjetas, ver una clase o enviar un cuestionario
 */
export type StreakRule = 'goal' | 'anyStudy';

/** Lo que pasó en un día además de la actividad. Si hubo clase vista y si hubo cuestionario enviado */
export interface StudySignals {
  lesson: boolean;
  quiz: boolean;
}

/** Una clase vista o un cuestionario enviado, con el momento en milisegundos */
export interface StudyMark {
  kind: keyof StudySignals;
  at: number;
}

/** Por qué cuenta un día. Sirve para decirle al alumno qué le falta o qué ya hizo */
export interface DayReasons {
  /** Cumplió la meta diaria */
  goal: boolean;
  /** Repasó al menos una tarjeta */
  cards: boolean;
  lesson: boolean;
  quiz: boolean;
}

export function dayReasons(
  activity: DayActivity | undefined,
  signals: StudySignals | undefined,
  goal: StreakGoal,
): DayReasons {
  return {
    goal: goalMet(activity, goal),
    cards: (activity?.cards ?? 0) > 0,
    lesson: signals?.lesson === true,
    quiz: signals?.quiz === true,
  };
}

/** Si un día cuenta para la racha con la regla dada */
export function dayCounts(
  activity: DayActivity | undefined,
  signals: StudySignals | undefined,
  goal: StreakGoal,
  rule: StreakRule = 'goal',
): boolean {
  const reasons = dayReasons(activity, signals, goal);
  if (rule === 'goal') return reasons.goal;
  return reasons.goal || reasons.cards || reasons.lesson || reasons.quiz;
}

/**
 * Junta las marcas por día de estudio. Una marca con un momento que no es un número se ignora. El
 * día cambia a las 4 a. m. de la zona del alumno, igual que para las tarjetas
 */
export function studySignalsByDay(
  marks: readonly StudyMark[],
  timeZone: string,
): Record<string, StudySignals> {
  const days: Record<string, StudySignals> = {};
  for (const mark of marks) {
    if (!Number.isFinite(mark.at)) continue;
    const day = studyDayOf(new Date(mark.at), timeZone);
    const entry = (days[day] ??= { lesson: false, quiz: false });
    entry[mark.kind] = true;
  }
  return days;
}

export function computeStreak(input: {
  activity: Readonly<Record<string, DayActivity>>;
  goal: StreakGoal;
  today: string;
  thresholds: Thresholds['streak'];
  /** Qué cuenta. Sin ella, solo la meta diaria */
  rule?: StreakRule;
  /** Clases vistas y cuestionarios enviados por día. Solo cuentan con la regla anyStudy */
  signals?: Readonly<Record<string, StudySignals>>;
}): StreakState {
  const rule = input.rule ?? 'goal';
  const signals = rule === 'anyStudy' ? (input.signals ?? {}) : {};
  const counts = (day: string) => dayCounts(input.activity[day], signals[day], input.goal, rule);
  const days = [...new Set([...Object.keys(input.activity), ...Object.keys(signals)])]
    .filter((day) => daysBetween(day, input.today) >= 0)
    .sort();
  const empty: StreakState = {
    current: 0,
    best: 0,
    freezesAvailable: 0,
    freezeDays: [],
    todayMet: false,
    closedDays: [],
  };
  const first = days[0];
  if (first === undefined) return empty;

  let current = 0;
  let best = 0;
  let freezes = 0;
  const freezeDays: string[] = [];
  const closedDays: ClosedDay[] = [];
  const span = daysBetween(first, input.today);
  for (let offset = 0; offset <= span; offset += 1) {
    const day = addDays(first, offset);
    const met = counts(day);
    const isToday = day === input.today;
    if (met) {
      current += 1;
      best = Math.max(best, current);
      if (current % input.thresholds.daysPerFreeze === 0) {
        freezes = Math.min(input.thresholds.maxFreezes, freezes + 1);
      }
    } else if (!isToday) {
      if (current > 0 && freezes > 0) {
        freezes -= 1;
        freezeDays.push(day);
      } else {
        current = 0;
      }
    }
    if (!isToday) closedDays.push({ day, goalMet: met, freezeUsed: freezeDays.at(-1) === day });
  }
  return {
    current,
    best,
    freezesAvailable: freezes,
    freezeDays,
    todayMet: counts(input.today),
    closedDays,
  };
}
