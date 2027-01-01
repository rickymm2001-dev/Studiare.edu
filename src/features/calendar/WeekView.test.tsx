// @vitest-environment jsdom
// La semana con horas, sola. Arrastrar con el ratón mueve, alarga y dibuja, Escape cancela, el dedo no arrastra y sin permiso
// de guardar no se mueve nada. jsdom no mide, así que aquí cada día mide 100 de ancho y cada hora 40 de alto
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withDetails, type CalendarDate } from '@/data/catalog/studentDates';
import { FIRST_HOUR, LAST_HOUR, marksByDay, weekOf } from '@/engines/agenda';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { dateMarks } from './dateMarks';
import { longDay } from './dayFormat';
import type { PieceActions } from './pieces';
import { wallClock } from './wallClock';
import { WeekView } from './WeekView';

const ZONE = 'America/Merida';
const DAYS = weekOf('2027-02-03');
const WEDNESDAY = '2027-02-03';
const THURSDAY = '2027-02-04';
const HOUR = 40;
/** El renglón de todo el día va arriba de la rejilla */
const ALL_DAY = 50;
const TOP = 100;

const date = (patch: Partial<CalendarDate> = {}): CalendarDate => ({
  ...withDetails({
    id: '11111111-1111-4111-8111-111111111111',
    kind: 'partial',
    subjectId: null,
    subjectTitle: 'Bioquímica',
    day: WEDNESDAY,
    note: '',
    isPrivate: true,
  }),
  startsAt: '09:00',
  endsAt: '11:00',
  ...patch,
});

const actions = {
  editable: true,
  open: vi.fn(),
  add: vi.fn(),
  move: vi.fn(),
  paint: vi.fn(),
  edit: vi.fn(),
  toggleDone: vi.fn(),
  remove: vi.fn(),
} satisfies PieceActions;

const show = (dates: CalendarDate[], patch: Partial<PieceActions> = {}) => {
  const marks = marksByDay(dateMarks(dates));
  render(
    <WeekView
      days={DAYS}
      today="2027-02-01"
      selected={WEDNESDAY}
      timeZone={ZONE}
      dayOf={(day) => ({
        marks: marks.get(day) ?? [],
        scheduled: 0,
        done: 0,
        studied: [],
        notes: [],
      })}
      onSelect={vi.fn()}
      actions={{ ...actions, ...patch }}
      draft={null}
    />,
  );
  const week = screen.getByRole('region', { name: calendarDatesText.week.label });
  const place = (at: string, top: number, height: number) => {
    week.querySelectorAll<HTMLElement>(`[data-drop-at="${at}"]`).forEach((cell, index) => {
      cell.getBoundingClientRect = () => new DOMRect(index * 100, top, 100, height);
    });
  };
  const tall = (LAST_HOUR - FIRST_HOUR) * HOUR;
  place('allDay', ALL_DAY, 40);
  place('hours', TOP, tall);
  const scroller = week.querySelector<HTMLElement>('[data-scroller]');
  if (scroller) scroller.getBoundingClientRect = () => new DOMRect(0, TOP, 700, tall);
  return week;
};
/** El punto de un día y una hora */
const at = (day: string, hour: number) => ({
  clientX: DAYS.indexOf(day) * 100 + 50,
  clientY: TOP + (hour - FIRST_HOUR) * HOUR,
});
const exam = () => screen.getByRole('button', { name: /^Parcial de Bioquímica/ });
const press = (element: Element, point: object, pointerType = 'mouse') => {
  fireEvent.pointerDown(element, { button: 0, pointerType, ...point });
};

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('WeekView', () => {
  it('mueve de día y de hora sin que brinque, de media en media hora', () => {
    show([date()]);
    // Se agarra a las 10, que es a la mitad
    press(exam(), at(WEDNESDAY, 10));
    fireEvent.pointerMove(window, at(THURSDAY, 13.1));
    // Mientras se arrastra ya se ve en su lugar nuevo
    expect(within(exam()).getByText('12 a 2 p. m.')).toBeInTheDocument();
    expect(actions.move).not.toHaveBeenCalled();
    fireEvent.pointerUp(window, at(THURSDAY, 13.1));
    expect(actions.move).toHaveBeenCalledWith(expect.objectContaining({ day: WEDNESDAY }), {
      day: THURSDAY,
      startsAt: '12:00',
      endsAt: '14:00',
    });
  });

  it('soltarla en Todo el día le quita la hora', () => {
    show([date()]);
    press(exam(), at(WEDNESDAY, 9));
    const top = { clientX: 250, clientY: ALL_DAY + 10 };
    fireEvent.pointerMove(window, top);
    fireEvent.pointerUp(window, top);
    expect(actions.move).toHaveBeenCalledWith(expect.anything(), {
      day: WEDNESDAY,
      startsAt: null,
      endsAt: null,
    });
  });

  it('desde la orilla de abajo la alarga', () => {
    show([date()]);
    const edge = exam().querySelector('[data-resize]');
    if (!edge) throw new Error('No hay orilla');
    press(edge, at(WEDNESDAY, 11));
    fireEvent.pointerMove(window, at(WEDNESDAY, 12.5));
    fireEvent.pointerUp(window, at(WEDNESDAY, 12.5));
    expect(actions.move).toHaveBeenCalledWith(expect.anything(), {
      day: WEDNESDAY,
      startsAt: '09:00',
      endsAt: '12:30',
    });
  });

  it('en un hueco dibuja el tramo y abre el alta rápida con él', () => {
    const week = show([]);
    const column = week.querySelector(`[data-drop="${THURSDAY}"][data-drop-at="hours"]`);
    if (!column) throw new Error('No hay columna');
    press(column, at(THURSDAY, 15));
    fireEvent.pointerMove(window, at(THURSDAY, 16.9));
    expect(screen.getByText('3 a 5 p. m.')).toBeInTheDocument();
    fireEvent.pointerUp(window, at(THURSDAY, 16.9));
    expect(actions.add).toHaveBeenCalledTimes(1);
    expect(actions.add).toHaveBeenCalledWith(
      { day: THURSDAY, startsAt: '15:00', endsAt: '17:00' },
      expect.any(Element),
    );
    // El clic que sigue a soltar no abre otra
    fireEvent.click(column, at(THURSDAY, 16.9));
    expect(actions.add).toHaveBeenCalledTimes(1);
  });

  it('Escape cancela, y un movimiento de nada es un clic', () => {
    show([date()]);
    press(exam(), at(WEDNESDAY, 10));
    fireEvent.pointerMove(window, at(THURSDAY, 15));
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.pointerUp(window, at(THURSDAY, 15));
    expect(actions.move).not.toHaveBeenCalled();
    expect(within(exam()).getByText('9 a 11 a. m.')).toBeInTheDocument();

    const { clientX, clientY } = at(WEDNESDAY, 10);
    press(exam(), { clientX, clientY });
    fireEvent.pointerMove(window, { clientX: clientX + 2, clientY: clientY + 2 });
    fireEvent.pointerUp(window, { clientX: clientX + 2, clientY: clientY + 2 });
    expect(actions.move).not.toHaveBeenCalled();
  });

  it('con el dedo no arrastra, porque así se recorre la pantalla', () => {
    show([date()]);
    press(exam(), at(WEDNESDAY, 10), 'touch');
    fireEvent.pointerMove(window, at(THURSDAY, 15));
    fireEvent.pointerUp(window, at(THURSDAY, 15));
    expect(actions.move).not.toHaveBeenCalled();
  });

  it('sin poder guardar se abre y no se mueve ni se agrega', () => {
    const week = show([date()], { editable: false });
    press(exam(), at(WEDNESDAY, 10));
    fireEvent.pointerMove(window, at(THURSDAY, 15));
    fireEvent.pointerUp(window, at(THURSDAY, 15));
    fireEvent.keyDown(exam(), { key: 'Delete' });
    const column = week.querySelector(`[data-drop="${THURSDAY}"][data-drop-at="hours"]`);
    if (column) fireEvent.click(column, at(THURSDAY, 15));
    expect(actions.move).not.toHaveBeenCalled();
    expect(actions.remove).not.toHaveBeenCalled();
    expect(actions.add).not.toHaveBeenCalled();
    fireEvent.click(exam());
    expect(actions.open).toHaveBeenCalledTimes(1);
  });

  it('lo que se encima va en carriles y cada fecha dice su día', () => {
    show([date(), date({ id: '22222222-2222-4222-8222-222222222222', title: 'Seminario' })]);
    const other = screen.getByRole('button', { name: /^Seminario/ });
    expect(exam().style.width).toBe(other.style.width);
    expect(exam().style.left).not.toBe(other.style.left);
    expect(other).toHaveAccessibleName(new RegExp(longDay(WEDNESDAY)));
  });
});

describe('wallClock', () => {
  it('da el día y los minutos del reloj del alumno, también de madrugada', () => {
    expect(wallClock(new Date('2027-02-03T07:30:00Z'), ZONE)).toEqual({
      day: '2027-02-03',
      minutes: 90,
    });
    expect(wallClock(new Date('2027-02-03T05:59:00Z'), ZONE)).toEqual({
      day: '2027-02-02',
      minutes: 23 * 60 + 59,
    });
  });
});
