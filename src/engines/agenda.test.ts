import { describe, expect, it } from 'vitest';
import {
  AGENDA_DAYS,
  agendaByMonth,
  agendaDays,
  DONE_CALENDAR,
  marksByDay,
  monthWeeks,
  moveCalendarDay,
  PERSONAL_CALENDAR,
  REVIEWS_CALENDAR,
  showsCalendar,
  subjectCalendar,
  upcomingMarks,
  visibleMarks,
  type CalendarMark,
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
