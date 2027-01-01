import { describe, expect, it } from 'vitest';
import {
  AGENDA_DAYS,
  agendaByMonth,
  agendaDays,
  blockOf,
  clockOf,
  DONE_CALENDAR,
  drawnSpan,
  dropSpan,
  hourRange,
  laneBlocks,
  marksByDay,
  minutesOf,
  monthWeeks,
  moveCalendarDay,
  nudgeSpan,
  PERSONAL_CALENDAR,
  resizeSpan,
  REVIEWS_CALENDAR,
  sameSpan,
  showsCalendar,
  snapMinutes,
  subjectCalendar,
  upcomingMarks,
  visibleMarks,
  weekOf,
  type CalendarMark,
  type DateSpan,
} from './agenda';

const mark = (id: string, day: string, patch: Partial<CalendarMark> = {}): CalendarMark => ({
  id,
  day,
  calendar: subjectCalendar('bio'),
  exam: true,
  ...patch,
});
const NONE = { hidden: new Set<string>(), onlyExams: false };

describe('filtros del calendario', () => {
  const exam = mark('a', '2027-01-22');
  const own = mark('b', '2027-01-20', { calendar: PERSONAL_CALENDAR, exam: false });

  it('sin filtros se ve todo', () => {
    expect(visibleMarks([exam, own], NONE)).toEqual([exam, own]);
    expect(showsCalendar(NONE, REVIEWS_CALENDAR)).toBe(true);
  });
  it('un calendario apagado no se ve y los demás sí', () => {
    const filter = { hidden: new Set([subjectCalendar('bio'), DONE_CALENDAR]), onlyExams: false };
    expect(visibleMarks([exam, own], filter)).toEqual([own]);
    expect(showsCalendar(filter, DONE_CALENDAR)).toBe(false);
    expect(showsCalendar(filter, REVIEWS_CALENDAR)).toBe(true);
  });
  it('solo exámenes quita lo demás, también los repasos', () => {
    const filter = { hidden: new Set<string>(), onlyExams: true };
    expect(visibleMarks([exam, own], filter)).toEqual([exam]);
    expect(showsCalendar(filter, REVIEWS_CALENDAR)).toBe(false);
  });
});

describe('semanas de un mes', () => {
  it('son completas, de lunes a domingo', () => {
    const weeks = monthWeeks({ year: 2027, month: 1 });
    expect(weeks).toHaveLength(5);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0]?.[0]).toBe('2026-12-28');
    expect(weeks.at(-1)?.[6]).toBe('2027-01-31');
  });
  it('un febrero de 28 días que empieza en lunes son cuatro semanas', () => {
    expect(monthWeeks({ year: 2027, month: 2 })).toHaveLength(4);
  });
  it('un mes que empieza en domingo llega a seis', () => {
    expect(monthWeeks({ year: 2027, month: 8 })).toHaveLength(6);
  });
});

describe('mover el día con el teclado', () => {
  it('Re Pág y Av Pág cambian de mes sin salirse de él', () => {
    expect(moveCalendarDay('2027-01-31', 'PageDown')).toBe('2027-02-28');
    expect(moveCalendarDay('2027-01-15', 'PageUp')).toBe('2026-12-15');
  });
  it('las flechas siguen como en la rejilla de siempre', () => {
    expect(moveCalendarDay('2027-01-31', 'ArrowRight')).toBe('2027-02-01');
    expect(moveCalendarDay('2027-01-31', 'a')).toBeNull();
  });
});

describe('agenda', () => {
  const nothing = () => [];
  it('solo trae los días con algo, en orden y dentro de las cuatro semanas', () => {
    const last = '2027-02-07';
    const days = agendaDays({
      from: '2027-01-11',
      marks: marksByDay([mark('fuera', '2027-02-08'), mark('b', last), mark('a', '2027-01-22')]),
      scheduled: new Map([
        ['2027-01-12', 24],
        ['2027-01-13', 0],
      ]),
      doneOn: (day) => (day === '2027-01-11' ? ['Clase vista'] : []),
    });
    expect(AGENDA_DAYS).toBe(28);
    expect(days.map((row) => row.day)).toEqual(['2027-01-11', '2027-01-12', '2027-01-22', last]);
    expect(days[1]).toEqual({ day: '2027-01-12', marks: [], scheduled: 24, done: [] });
    expect(agendaByMonth(days).map(({ month, days: rows }) => [month, rows.length])).toEqual([
      ['2027-01', 3],
      ['2027-02', 1],
    ]);
  });
  it('dos fechas del mismo día quedan juntas y en su orden', () => {
    const [row] = agendaDays({
      from: '2027-01-11',
      marks: marksByDay([mark('a', '2027-01-11'), mark('b', '2027-01-11')]),
      scheduled: new Map(),
      doneOn: nothing,
    });
    expect(row?.marks.map(({ id }) => id)).toEqual(['a', 'b']);
  });
  it('sin nada es una lista vacía', () => {
    const input = { from: '2027-01-11', marks: new Map(), scheduled: new Map(), doneOn: nothing };
    expect(agendaDays(input)).toEqual([]);
    expect(agendaByMonth([])).toEqual([]);
  });
});

describe('lo que sigue', () => {
  it('cuenta los días desde hoy, sin lo que ya pasó y con tope', () => {
    const marks = [
      mark('c', '2027-02-03'),
      mark('pasada', '2027-01-10'),
      mark('a', '2027-01-11'),
      mark('b', '2027-01-22'),
    ];
    expect(upcomingMarks(marks, '2027-01-11', 2).map((row) => [row.mark.id, row.days])).toEqual([
      ['a', 0],
      ['b', 11],
    ]);
  });
});

describe('lo que sigue', () => {
  it('un pendiente ya hecho no sigue', () => {
    const today = '2027-01-11';
    const open = mark('a', '2027-01-12', { exam: false, done: false });
    const done = mark('b', '2027-01-11', { exam: false, done: true });
    expect(upcomingMarks([done, open], today, 4).map((row) => row.mark.id)).toEqual(['a']);
  });
});

describe('semana y horas', () => {
  const span = (startsAt: string | null, endsAt: string | null = null): DateSpan => ({
    day: '2027-01-13',
    startsAt,
    endsAt,
  });

  it('la semana va de lunes a domingo, también la que cruza de año', () => {
    expect(weekOf('2027-01-01')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    expect(weekOf('2027-01-04')[0]).toBe('2027-01-04');
    expect(weekOf('2027-01-10')[0]).toBe('2027-01-04');
  });

  it('las horas van y vienen en minutos, y fuera del día se quedan en la orilla', () => {
    expect(minutesOf('09:30')).toBe(570);
    expect(clockOf(570)).toBe('09:30');
    expect(clockOf(-20)).toBe('00:00');
    expect(clockOf(24 * 60)).toBe('23:59');
    expect(snapMinutes(589)).toBe(570);
  });

  it('una fecha sin término ocupa una hora, y una de todo el día no va en la rejilla', () => {
    expect(blockOf(span('09:00'))).toEqual({ start: 540, end: 600 });
    expect(blockOf(span('09:00', '11:00'))).toEqual({ start: 540, end: 660 });
    expect(blockOf(span('23:30'))).toEqual({ start: 1410, end: 1440 });
    expect(blockOf(span(null))).toBeNull();
  });

  it('la rejilla crece solo si algo queda fuera', () => {
    expect(hourRange([])).toEqual({ from: 6, to: 23 });
    expect(hourRange([{ start: 540, end: 660 }])).toEqual({ from: 6, to: 23 });
    expect(hourRange([{ start: 30, end: 90 }])).toEqual({ from: 0, to: 23 });
    expect(hourRange([{ start: 1410, end: 1440 }])).toEqual({ from: 6, to: 24 });
  });

  it('lo que se encima comparte el ancho, y lo que solo se toca no', () => {
    const lanes = laneBlocks([
      { item: 'c', start: 720, end: 780 },
      { item: 'a', start: 540, end: 660 },
      { item: 'b', start: 600, end: 720 },
      { item: 'd', start: 660, end: 720 },
    ]);
    expect(lanes.map(({ item, lane, lanes: total }) => [item, lane, total])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
      ['d', 0, 2],
      ['c', 0, 1],
    ]);
    expect(laneBlocks([])).toEqual([]);
  });

  it('al soltarla en otro día conserva la hora, en todo el día la pierde y en la rejilla la gana', () => {
    const timed = span('09:00', '11:00');
    expect(dropSpan(timed, { day: '2027-01-20', at: 'keep' })).toEqual({
      day: '2027-01-20',
      startsAt: '09:00',
      endsAt: '11:00',
    });
    expect(dropSpan(timed, { day: '2027-01-20', at: 'allDay' })).toEqual({
      day: '2027-01-20',
      startsAt: null,
      endsAt: null,
    });
    expect(dropSpan(timed, { day: '2027-01-13', at: 720 })).toEqual(span('12:00', '14:00'));
    expect(dropSpan(span(null), { day: '2027-01-13', at: 720 })).toEqual(span('12:00', '13:00'));
    // Sin hora de término sigue sin ella
    expect(dropSpan(span('09:00'), { day: '2027-01-13', at: 720 })).toEqual(span('12:00'));
  });

  it('nunca pasa de la medianoche, y conserva lo que dura', () => {
    expect(dropSpan(span('09:00', '11:00'), { day: '2027-01-13', at: 1410 })).toEqual(
      span('22:00', '23:59'),
    );
    expect(dropSpan(span('09:00', '11:00'), { day: '2027-01-13', at: -90 })).toEqual(
      span('00:00', '02:00'),
    );
  });

  it('al estirarla dura por lo menos media hora', () => {
    expect(resizeSpan(span('09:00', '11:00'), 720)).toEqual(span('09:00', '12:00'));
    expect(resizeSpan(span('09:00', '11:00'), 300)).toEqual(span('09:00', '09:30'));
    expect(resizeSpan(span('09:00'), 720)).toEqual(span('09:00', '12:00'));
    expect(resizeSpan(span(null), 720)).toEqual(span(null));
  });

  it('dibujar en un día vacío sirve hacia arriba y hacia abajo, y un clic da una hora', () => {
    const day = '2027-01-13';
    expect(drawnSpan(day, 545, 545)).toEqual(span('09:00', '10:00'));
    expect(drawnSpan(day, 545, 700)).toEqual(span('09:00', '12:00'));
    expect(drawnSpan(day, 700, 545)).toEqual(span('09:00', '12:00'));
    expect(drawnSpan(day, 1425, 1425)).toEqual(span('23:30', '23:59'));
  });

  it('con el teclado se mueve de día, de semana o de media hora', () => {
    const timed = span('09:00', '11:00');
    expect(nudgeSpan(timed, 'ArrowRight', true)?.day).toBe('2027-01-14');
    expect(nudgeSpan(timed, 'ArrowLeft', false)?.day).toBe('2027-01-12');
    expect(nudgeSpan(timed, 'ArrowDown', false)?.day).toBe('2027-01-20');
    expect(nudgeSpan(timed, 'ArrowUp', true)).toEqual(span('08:30', '10:30'));
    // Una de todo el día no tiene hora que mover
    expect(nudgeSpan(span(null), 'ArrowUp', true)?.day).toBe('2027-01-06');
    // En la orilla del día ya no hay a dónde
    expect(nudgeSpan(span('00:00', '01:00'), 'ArrowUp', true)).toBeNull();
    expect(nudgeSpan(timed, 'Enter', true)).toBeNull();
    expect(sameSpan(timed, { ...timed })).toBe(true);
    expect(sameSpan(timed, span('09:00'))).toBe(false);
  });
});
