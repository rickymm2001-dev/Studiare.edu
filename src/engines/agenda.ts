/**
 * Agenda del alumno, para el Calendario de pregrado.
 *
 * Qué hace. Decide qué fechas se ven con los filtros puestos, arma las semanas completas de un mes, junta en una lista
 * los días que traen algo y dice cuánto falta para lo que sigue. Para la semana con horas reparte en carriles lo que se
 * encima, dice de qué hora a qué hora va la rejilla y calcula a dónde queda una fecha que se mueve o se estira.
 * Entradas. Fechas con su día AAAA-MM-DD y la clave del calendario al que pertenecen, las tarjetas programadas por día y
 * los días con algo hecho. Hoy siempre lo da quien llama. Las horas son de pared, HH:MM, sin zona.
 * Salidas. Listas ordenadas por día. En un mismo día se respeta el orden en que llegaron.
 * Método. Aritmética de días de studyDay.ts, que no conoce horarios de verano. Las horas se cuentan en minutos desde la
 * medianoche. Los carriles se llenan de izquierda a derecha con lo que empieza primero.
 * Umbrales. La agenda enseña AGENDA_DAYS días, cuatro semanas. La rejilla va de FIRST_HOUR a LAST_HOUR y crece si algo
 * queda fuera. Una fecha sin hora de término ocupa DEFAULT_MINUTES. Mover y estirar va de SNAP_MINUTES en SNAP_MINUTES.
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
/** Las horas que enseña la semana cuando nada queda fuera */
export const FIRST_HOUR = 6;
export const LAST_HOUR = 23;
export const SNAP_MINUTES = 30;
export const DEFAULT_MINUTES = 60;
/** 23:59. La base no guarda las 24:00, así que lo que llega a la medianoche termina un minuto antes */
const LAST_MINUTE = 24 * 60 - 1;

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
  /** Un pendiente que ya se hizo */
  done?: boolean;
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

/** Las fechas de hoy en adelante, de la más próxima a la más lejana, con los días que faltan. Lo ya hecho no sigue */
export function upcomingMarks<T extends CalendarMark>(
  marks: readonly T[],
  today: string,
  limit: number,
): { mark: T; days: number }[] {
  return marks
    .filter((mark) => mark.day >= today && mark.done !== true)
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(0, limit)
    .map((mark) => ({ mark, days: daysBetween(today, mark.day) }));
}

// ------------------------------------------------------------------------------------------------------ Semana y horas

/** La semana de un día, de lunes a domingo */
export function weekOf(day: string): string[] {
  const monday = addDays(day, -weekdayIndex(day));
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

/** Minutos desde la medianoche de una hora HH:MM */
export const minutesOf = (clock: string): number =>
  Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

/** HH:MM de unos minutos. Fuera del día se queda en la orilla */
export function clockOf(minutes: number): string {
  const inside = Math.min(Math.max(Math.round(minutes), 0), LAST_MINUTE);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(inside / 60))}:${pad(inside % 60)}`;
}

/** Al múltiplo de SNAP_MINUTES que ya pasó, para que un clic caiga en la media hora que se ve debajo */
export const snapMinutes = (minutes: number): number =>
  Math.floor(minutes / SNAP_MINUTES) * SNAP_MINUTES;

/** Cuándo es una fecha. Sin startsAt es de todo el día */
export interface DateSpan {
  day: string;
  startsAt: string | null;
  endsAt: string | null;
}

/** Lo que ocupa en la rejilla, en minutos. null si es de todo el día */
export function blockOf(span: DateSpan): { start: number; end: number } | null {
  if (span.startsAt === null) return null;
  const start = minutesOf(span.startsAt);
  const end =
    span.endsAt === null ? start + DEFAULT_MINUTES : Math.max(minutesOf(span.endsAt), start + 1);
  return { start, end: Math.min(end, LAST_MINUTE + 1) };
}

/** De qué hora a qué hora va la rejilla, para que nada quede fuera */
export function hourRange(blocks: readonly { start: number; end: number }[]): {
  from: number;
  to: number;
} {
  return {
    from: Math.min(FIRST_HOUR, ...blocks.map((block) => Math.floor(block.start / 60))),
    to: Math.max(LAST_HOUR, ...blocks.map((block) => Math.ceil(block.end / 60))),
  };
}

export interface Lane<T> {
  item: T;
  start: number;
  end: number;
  /** El carril, desde 0 */
  lane: number;
  /** Cuántos carriles comparten lo que se encima */
  lanes: number;
}

/** Reparte en carriles lo que se encima en un día. Lo que no se encima con nada ocupa todo el ancho */
export function laneBlocks<T>(
  blocks: readonly { item: T; start: number; end: number }[],
): Lane<T>[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
  const placed: Lane<T>[] = [];
  let group: Lane<T>[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const block of group) block.lanes = ends.length;
    placed.push(...group);
    group = [];
    ends = [];
  };
  for (const block of sorted) {
    if (ends.length > 0 && ends.every((end) => end <= block.start)) close();
    const free = ends.findIndex((end) => end <= block.start);
    const lane = free === -1 ? ends.length : free;
    ends[lane] = block.end;
    group.push({ ...block, lane, lanes: 1 });
  }
  close();
  return placed;
}

/** Dónde se suelta. keep conserva la hora, allDay la quita y un número la pone ahí, en minutos */
export interface DropTarget {
  day: string;
  at: 'keep' | 'allDay' | number;
}

/** A dónde queda una fecha al soltarla. Conserva lo que dura y nunca pasa de la medianoche */
export function dropSpan(span: DateSpan, target: DropTarget): DateSpan {
  if (target.at === 'keep') {
    return { day: target.day, startsAt: span.startsAt, endsAt: span.endsAt };
  }
  if (target.at === 'allDay') return { day: target.day, startsAt: null, endsAt: null };
  const block = blockOf(span);
  const length = block ? block.end - block.start : DEFAULT_MINUTES;
  const start = Math.min(Math.max(target.at, 0), LAST_MINUTE + 1 - length);
  return {
    day: target.day,
    startsAt: clockOf(start),
    // La que no decía a qué hora termina sigue sin decirlo. La que era de todo el día gana una hora
    endsAt: block && span.endsAt === null ? null : clockOf(start + length),
  };
}

/** Cambia la hora de término. Como mínimo dura SNAP_MINUTES */
export function resizeSpan(span: DateSpan, end: number): DateSpan {
  const block = blockOf(span);
  const { day, startsAt } = span;
  if (block === null) return span;
  return { day, startsAt, endsAt: clockOf(Math.max(end, block.start + SNAP_MINUTES)) };
}

/** El tramo que se dibuja arrastrando en un día vacío, en cualquier dirección. Un clic da una hora */
export function drawnSpan(day: string, from: number, to: number): DateSpan {
  const start = snapMinutes(Math.min(from, to));
  const end = snapMinutes(Math.max(from, to)) + SNAP_MINUTES;
  return {
    day,
    startsAt: clockOf(start),
    endsAt: clockOf(end - start <= SNAP_MINUTES ? start + DEFAULT_MINUTES : end),
  };
}

/**
 * Mover con el teclado, la alternativa a arrastrar. Izquierda y derecha cambian de día, arriba y abajo de semana en el
 * mes y de media hora en la semana con horas. null si la tecla no mueve nada
 */
export function nudgeSpan(span: DateSpan, key: string, byHour: boolean): DateSpan | null {
  const { startsAt, endsAt } = span;
  const by = (days: number): DateSpan => ({ day: addDays(span.day, days), startsAt, endsAt });
  if (key === 'ArrowLeft') return by(-1);
  if (key === 'ArrowRight') return by(1);
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null;
  const sign = key === 'ArrowUp' ? -1 : 1;
  const block = blockOf(span);
  if (!byHour || block === null) return by(sign * 7);
  const next = dropSpan(span, { day: span.day, at: block.start + sign * SNAP_MINUTES });
  return next.startsAt === span.startsAt ? null : next;
}

export const sameSpan = (a: DateSpan, b: DateSpan): boolean =>
  a.day === b.day && a.startsAt === b.startsAt && a.endsAt === b.endsAt;
