/**
 * Agenda del alumno, para el Calendario de pregrado.
 *
 * Qué hace. Decide qué fechas se ven con los filtros puestos, arma las semanas completas de un mes, junta en una lista
 * los días que traen algo y dice cuánto falta para lo que sigue.
 * Entradas. Fechas con su día AAAA-MM-DD y la clave del calendario al que pertenecen, las tarjetas programadas por día y
 * los días con algo hecho. Hoy siempre lo da quien llama.
 * Salidas. Listas ordenadas por día. En un mismo día se respeta el orden en que llegaron.
 * Método. Aritmética de días de studyDay.ts, que no conoce horarios de verano.
 * Umbrales. La agenda enseña AGENDA_DAYS días, cuatro semanas.
 */
import {
  monthBounds,
  moveDayByKey,
  shiftMonth,
  weekdayIndex,
  yearMonthOf,
  type YearMonth,
} from './studyCalendar';
import { addDays, daysBetween } from './studyDay';

export const AGENDA_DAYS = 28;

/** Los calendarios que no son de una materia */
export const PERSONAL_CALENDAR = 'personal';
export const REVIEWS_CALENDAR = 'reviews';
export const DONE_CALENDAR = 'done';
export const subjectCalendar = (subjectId: string): string => `subject:${subjectId}`;

export interface CalendarMark {
  id: string;
  /** AAAA-MM-DD */
  day: string;
  /** La clave del calendario al que pertenece */
  calendar: string;
  /** Es un parcial, un ordinario o un extraordinario */
  exam: boolean;
}

export interface CalendarFilter {
  /** Las claves de los calendarios apagados */
  hidden: ReadonlySet<string>;
  /** Solo exámenes. Manda sobre los repasos y lo hecho, que no lo son */
  onlyExams: boolean;
}

/** Si un calendario que no trae exámenes, como el de los repasos, se ve */
export const showsCalendar = (filter: CalendarFilter, calendar: string): boolean =>
  !filter.onlyExams && !filter.hidden.has(calendar);

export function visibleMarks<T extends CalendarMark>(
  marks: readonly T[],
  filter: CalendarFilter,
): T[] {
  return marks.filter(
    (mark) => !filter.hidden.has(mark.calendar) && (mark.exam || !filter.onlyExams),
  );
}

export function marksByDay<T extends CalendarMark>(marks: readonly T[]): Map<string, T[]> {
  const days = new Map<string, T[]>();
  for (const mark of marks) {
    const list = days.get(mark.day);
    if (list) list.push(mark);
    else days.set(mark.day, [mark]);
  }
  return days;
}

/** Las semanas que tocan un mes, de lunes a domingo, con los días del mes de antes y del que sigue */
export function monthWeeks({ year, month }: YearMonth): string[][] {
  const { first, last } = monthBounds(year, month);
  const weeks: string[][] = [];
  for (let start = addDays(first, -weekdayIndex(first)); start <= last; start = addDays(start, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, index) => addDays(start, index)));
  }
  return weeks;
}

/** Re Pág y Av Pág cambian de mes en el mismo número de día, o el último si ese mes es más corto. Lo demás, moveDayByKey */
export function moveCalendarDay(day: string, key: string): string | null {
  if (key !== 'PageUp' && key !== 'PageDown') return moveDayByKey(day, key);
  const { year, month } = yearMonthOf(day);
  const target = shiftMonth(year, month, key === 'PageUp' ? -1 : 1);
  const { first, last } = monthBounds(target.year, target.month);
  const same = `${first.slice(0, 8)}${day.slice(8)}`;
  return same > last ? last : same;
}

export interface AgendaDay<T extends CalendarMark> {
  day: string;
  marks: readonly T[];
  /** Tarjetas programadas */
  scheduled: number;
  /** Lo hecho, ya en palabras */
  done: readonly string[];
}

/** Los días que traen algo, a partir de from. Un día vacío no sale */
export function agendaDays<T extends CalendarMark>(input: {
  from: string;
  length?: number;
  marks: ReadonlyMap<string, readonly T[]>;
  scheduled: ReadonlyMap<string, number>;
  doneOn: (day: string) => readonly string[];
}): AgendaDay<T>[] {
  return Array.from({ length: input.length ?? AGENDA_DAYS }, (_, index) => {
    const day = addDays(input.from, index);
    return {
      day,
      marks: input.marks.get(day) ?? [],
      scheduled: input.scheduled.get(day) ?? 0,
      done: input.doneOn(day),
    };
  }).filter((row) => row.marks.length > 0 || row.scheduled > 0 || row.done.length > 0);
}

/** Los días de la agenda, por mes y en orden */
export function agendaByMonth<T extends CalendarMark>(
  days: readonly AgendaDay<T>[],
): { month: string; days: AgendaDay<T>[] }[] {
  const months: { month: string; days: AgendaDay<T>[] }[] = [];
  for (const row of days) {
    const month = row.day.slice(0, 7);
    const last = months.at(-1);
    if (last?.month === month) last.days.push(row);
    else months.push({ month, days: [row] });
  }
  return months;
}

/** Las fechas de hoy en adelante, de la más próxima a la más lejana, con los días que faltan */
export function upcomingMarks<T extends CalendarMark>(
  marks: readonly T[],
  today: string,
  limit: number,
): { mark: T; days: number }[] {
  return marks
    .filter((mark) => mark.day >= today)
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(0, limit)
    .map((mark) => ({ mark, days: daysBetween(today, mark.day) }));
}
