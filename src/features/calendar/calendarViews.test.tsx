// @vitest-environment jsdom
// Cada pieza del Calendario de pregrado por separado, con datos inventados
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { withDetails, type CalendarDate, type StudentDate } from '@/data/catalog/studentDates';
import { marksByDay } from '@/engines/agenda';
import { t } from '@/i18n/es-MX';
import { studentCalendarText as text } from '@/i18n/lanes/studentCalendar';
import { AgendaView } from './AgendaView';
import { calendarOptions, dateMarks, nextMarks } from './dateMarks';
import { MiniMonth } from './MiniMonth';
import { MonthView, type MonthDay } from './MonthView';
import { MyCalendars } from './MyCalendars';
import { MyDayPanel, type MyDay } from './MyDayPanel';
import type { PieceActions } from './pieces';

afterEach(cleanup);

const TODAY = '2027-01-11';
const EXAM = '2027-01-22';
const date = (id: string, patch: Partial<StudentDate> = {}): StudentDate => ({
  id,
  kind: 'partial',
  subjectId: 'bio',
  subjectTitle: 'Bioquímica',
  day: EXAM,
  note: '',
  isPrivate: true,
  ...patch,
});
const DATES = [
  date('a', { note: 'Temas <b>1</b> a 4' }),
  date('b', { kind: 'other', subjectId: null, subjectTitle: null, day: TODAY }),
];
const MARKS = dateMarks(DATES);
const EMPTY: MonthDay = { marks: [], scheduled: 0, done: 0, studied: [], notes: [] };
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

describe('fechas y calendarios', () => {
  it('la materia lleva su tono, lo personal sin color va en blanco y solo un examen es examen', () => {
    expect(MARKS.map(({ tone, exam, calendar }) => [tone, exam, calendar])).toEqual([
      [3, true, 'subject:bio'],
      ['plain', false, 'personal'],
    ]);
  });
  it('solo hay calendarios de lo que existe', () => {
    expect(calendarOptions([]).map(({ key }) => key)).toEqual(['reviews', 'done']);
    expect(calendarOptions(DATES).map(({ label }) => label)).toEqual([
      'Bioquímica',
      text.calendars.personal,
      t.calendar.legendItems.reviews,
      'Lo que ya hiciste',
    ]);
  });
});

describe('MonthView', () => {
  it('pinta tarjetas y fechas, y con muchas dice cuántas faltan', async () => {
    const onSelect = vi.fn();
    const many = ['1', '2', '3', '4'].map((id) => dateMarks([date(id)])).flat();
    render(
      <MonthView
        month={{ year: 2027, month: 1 }}
        today={TODAY}
        selected={TODAY}
        busiest={EXAM}
        dayOf={(day) =>
          day === EXAM
            ? { ...EMPTY, marks: many, scheduled: 41, notes: ['Parcial de Bioquímica'] }
            : EMPTY
        }
        onSelect={onSelect}
      />,
    );
    const cell = screen.getByRole('button', {
      name: 'viernes, 22 de enero. Parcial de Bioquímica',
    });
    expect(within(cell).getByText('41')).toBeInTheDocument();
    expect(within(cell).getAllByText('Parcial de Bioquímica')).toHaveLength(2);
    expect(within(cell).getByText(text.moreMarks(2))).toBeInTheDocument();
    expect(screen.getByRole('button', { current: 'date' })).toHaveAccessibleName(/11 de enero/);
    await userEvent.setup().click(cell);
    expect(onSelect).toHaveBeenCalledWith(EXAM);
  });

  it('en el calendario nuevo el título usa varios renglones, la hora de inicio se lee y el color va en la orilla y la seña', () => {
    const timed = { ...withDetails(date('a')), startsAt: '09:00', endsAt: '11:00' };
    const other: CalendarDate = { ...withDetails(date('b')), kind: 'pending' };
    const month = (dates: CalendarDate[]) => (
      <MonthView
        month={{ year: 2027, month: 1 }}
        today={TODAY}
        selected={TODAY}
        busiest={null}
        dayOf={(day) => (day === EXAM ? { ...EMPTY, marks: dateMarks(dates) } : EMPTY)}
        onSelect={vi.fn()}
        actions={actions}
      />
    );
    const piece = () =>
      screen.getByRole('button', { name: /^Parcial de Bioquímica, 9 a 11\u00a0a\.\u00a0m\./ });
    const { rerender } = render(month([timed]));
    // Sola en su día
    expect(within(piece()).getByText('Parcial de Bioquímica').parentElement).toHaveClass(
      'line-clamp-3',
    );
    expect(within(piece()).getByText('9 a. m.')).not.toHaveClass('hidden');
    expect(piece()).toHaveClass('border-tone-3', 'font-bold');
    expect(piece().querySelector('svg')).toHaveClass('stroke-tone-3');
    rerender(month([timed, other]));
    expect(within(piece()).getByText('Parcial de Bioquímica').parentElement).toHaveClass(
      'line-clamp-2',
    );
    expect(screen.getByRole('button', { name: /^Pendiente de Bioquímica/ })).toHaveClass(
      'border-tone-3',
      'font-medium',
    );
  });
});

describe('MonthView, un día con muchas cosas', () => {
  const pending = (id: string, patch: Partial<CalendarDate> = {}): CalendarDate => ({
    ...withDetails(date(id)),
    kind: 'pending',
    title: `Pendiente ${id}`,
    ...patch,
  });
  const crowded = dateMarks([
    pending('p', { doneAt: '2027-01-10T12:00:00Z' }),
    pending('q'),
    pending('r'),
    { ...withDetails(date('x')), startsAt: '09:00' },
  ]);

  it('el examen va primero y lo demás se abre en su día, sin abrir el alta', async () => {
    const onSelect = vi.fn();
    const onShow = vi.fn();
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    actions.add.mockClear();
    render(
      <MonthView
        month={{ year: 2027, month: 1 }}
        today={TODAY}
        selected={TODAY}
        busiest={null}
        dayOf={(day) => (day === EXAM ? { ...EMPTY, marks: crowded } : EMPTY)}
        onSelect={onSelect}
        onShow={onShow}
        actions={actions}
      />,
    );
    const pieces = [...document.querySelectorAll<HTMLElement>('[data-piece]')];
    expect(pieces.map((piece) => piece.dataset.piece)).toEqual(['x', 'q']);
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: /^\+2 más, .*viernes, 22 de enero/ }));
    expect(onShow).toHaveBeenCalledExactlyOnceWith(EXAM);
    expect(actions.add).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('Lo que sigue no repite el día elegido, y el próximo examen sale aunque haya muchos pendientes', () => {
    const marks = dateMarks([
      pending('hoy', { day: TODAY }),
      ...['1', '2', '3', '4'].map((id) => pending(id, { day: `2027-01-1${id}` })),
      withDetails(date('examen')),
    ]);
    const ids = (selected: string, limit = 3) =>
      nextMarks(marks, { today: TODAY, selected, limit }).map(({ mark }) => mark.id);
    expect(ids(TODAY)).toEqual(['2', '3', 'examen']);
    expect(ids(EXAM)).toEqual(['hoy', '1', '2']);
    expect(ids(TODAY, 9)).toEqual(['2', '3', '4', 'examen']);
  });
});

describe('MiniMonth', () => {
  it('se hojea solo, elige un día y sigue al mes del centro', async () => {
    const onSelect = vi.fn();
    const props = { today: TODAY, selected: TODAY, marks: marksByDay(MARKS), onSelect };
    const { rerender } = render(<MiniMonth month={{ year: 2027, month: 1 }} {...props} />);
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: /22 de enero. Parcial/ })).toBeVisible();
    await user.click(screen.getByRole('button', { name: text.mini.next }));
    await user.click(screen.getByRole('button', { name: /14 de febrero/ }));
    expect(onSelect).toHaveBeenCalledWith('2027-02-14');
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toHaveAttribute('data-mini-day', '2027-02-15');
    // Al hojearlo dice su mes. Al seguir al centro calla, porque el título del centro ya lo dice
    expect(document.querySelector('[aria-live]')).toHaveTextContent('febrero de 2027');
    rerender(<MiniMonth month={{ year: 2027, month: 3 }} {...props} />);
    expect(screen.getByRole('heading', { level: 2, name: 'marzo de 2027' })).toBeVisible();
    expect(document.querySelector('[aria-live]')).toBeEmptyDOMElement();
  });
});

describe('AgendaView', () => {
  const view = (patch: Partial<Parameters<typeof AgendaView>[0]> = {}) => (
    <AgendaView
      days={[
        { day: TODAY, marks: [], scheduled: 24, done: ['Repasaste 3 tarjetas.'] },
        { day: '2027-02-03', marks: MARKS.slice(0, 1), scheduled: 0, done: [] },
      ]}
      today={TODAY}
      selected={TODAY}
      filtered={false}
      onSelect={() => undefined}
      {...patch}
    />
  );
  it('agrupa por mes, y la nota se ve como texto', async () => {
    const onSelect = vi.fn();
    render(view({ onSelect }));
    expect(screen.getAllByRole('heading').map((node) => node.textContent)).toEqual([
      'enero de 2027',
      'febrero de 2027',
    ]);
    expect(screen.getByText('24 tarjetas previstas')).toBeVisible();
    expect(screen.getByText('Temas <b>1</b> a 4')).toBeVisible();
    await userEvent.setup().click(screen.getByRole('button', { name: /3 de febrero/ }));
    expect(onSelect).toHaveBeenCalledWith('2027-02-03');
  });
  it('Supr borra la fecha y el foco pasa al renglón que sigue, o al de antes si era el último', async () => {
    const user = userEvent.setup();
    const marks = dateMarks([date('a'), date('b', { kind: 'ordinary' })]);
    const days = [{ day: EXAM, marks, scheduled: 0, done: [] }];
    const { rerender } = render(view({ days, actions }));
    const row = (name: string) => screen.getByRole('button', { name });
    expect(row('Parcial de Bioquímica')).toHaveAttribute('aria-keyshortcuts', 'Delete');
    act(() => {
      row('Parcial de Bioquímica').focus();
    });
    await user.keyboard('{Delete}');
    expect(actions.remove).toHaveBeenLastCalledWith(marks[0]);
    expect(row('Ordinario de Bioquímica')).toHaveFocus();
    await user.keyboard('{Delete}');
    expect(actions.remove).toHaveBeenLastCalledWith(marks[1]);
    expect(row('Parcial de Bioquímica')).toHaveFocus();
    // Sin poder guardar la tecla no hace nada
    actions.remove.mockClear();
    rerender(view({ days, actions: { ...actions, editable: false } }));
    await user.keyboard('{Delete}');
    expect(actions.remove).not.toHaveBeenCalled();
  });
  it('vacía dice si es por los filtros', () => {
    const { rerender } = render(view({ days: [] }));
    expect(screen.getByText(text.agenda.empty)).toBeVisible();
    rerender(view({ days: [], filtered: true }));
    expect(screen.getByText(text.agenda.emptyFiltered)).toBeVisible();
  });
});

describe('MyCalendars', () => {
  it('avisa lo que se prende y apaga, y con solo exámenes lo demás queda fijo', async () => {
    const onToggle = vi.fn();
    const onOnlyExams = vi.fn();
    const props = {
      options: calendarOptions(DATES),
      hidden: new Set(['reviews']),
      onToggle,
      onOnlyExams,
    };
    const { rerender } = render(<MyCalendars {...props} onlyExams={false} />);
    const user = userEvent.setup();
    const reviews = screen.getByRole('checkbox', { name: t.calendar.legendItems.reviews });
    expect(reviews).not.toBeChecked();
    await user.click(reviews);
    expect(onToggle).toHaveBeenCalledWith('reviews');
    await user.click(screen.getByRole('switch', { name: text.calendars.onlyExams }));
    expect(onOnlyExams).toHaveBeenCalledWith(true);
    rerender(<MyCalendars {...props} onlyExams />);
    expect(reviews).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Bioquímica' })).toBeEnabled();
    rerender(<MyCalendars {...props} onlyExams={null} />);
    expect(screen.queryByRole('switch')).toBeNull();
  });
});

describe('MyDayPanel', () => {
  const info: MyDay = {
    day: TODAY,
    marks: MARKS.slice(1),
    done: ['Repasaste 3 tarjetas.'],
    planned: { reviews: 24, newCards: 8 },
    notice: null,
    canStart: true,
  };
  const panel = (patch: Partial<Parameters<typeof MyDayPanel>[0]> = {}) => (
    <MemoryRouter>
      <MyDayPanel
        today={TODAY}
        info={info}
        onAdd={null}
        upcoming={MARKS.slice(0, 1).map((mark) => ({ mark, days: 11 }))}
        month={{
          day: '2027-01-01',
          scheduled: 366,
          busiest: { day: '2027-01-14', count: 41 },
          note: null,
        }}
        {...patch}
      />
    </MemoryRouter>
  );
  it('debajo de la agenda no repite el día ni lo que sigue, y deja la carga del mes', () => {
    const narrow = '@max-[56rem]:hidden';
    const named = (name: string) => screen.getByRole('region', { name });
    render(panel({ afterAgenda: true }));
    expect(named(text.day.title)).toHaveClass(narrow);
    expect(named(text.next.title)).toHaveClass(narrow);
    expect(named(t.calendar.month.title)).not.toHaveClass(narrow);
    cleanup();
    render(panel());
    expect(named(text.day.title)).not.toHaveClass(narrow);
  });

  it('junta el día, lo que sigue y el mes', () => {
    render(panel());
    const day = screen.getByRole('region', { name: text.day.title });
    expect(within(day).getByText('24 repasos')).toBeVisible();
    expect(within(day).getByText('y 8 tarjetas nuevas')).toBeVisible();
    expect(within(day).getByRole('link', { name: t.calendar.detail.start })).toBeVisible();
    expect(within(day).queryByRole('button')).toBeNull();
    const next = screen.getByRole('region', { name: text.next.title });
    expect(within(next).getByText('Faltan 11 días')).toBeVisible();
    // El día más cargado se dice una sola vez, en Este mes
    expect(within(next).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('region', { name: t.calendar.month.title })).toHaveTextContent(
      '366 tarjetas previstas en enero. El día más cargado es el jueves 14, con 41.',
    );
  });
  it('sin fechas ni carga no pinta Lo que sigue, y agregar sale solo si se puede', async () => {
    const onAdd = vi.fn();
    render(panel({ upcoming: [], onAdd }));
    expect(screen.queryByRole('region', { name: text.next.title })).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Agregar el 11 de enero' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });
});
