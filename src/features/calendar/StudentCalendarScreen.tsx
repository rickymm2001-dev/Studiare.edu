// El Calendario de pregrado. Una sola superficie con tres zonas separadas por líneas finas. A la izquierda el calendario
// chico y Mis calendarios, al centro el mes o la agenda, y a la derecha Mi día con lo que sigue. En una laptop se va primero
// la columna izquierda, para que Mi día siga al lado del mes y tocar un día enseñe su detalle sin bajar. Mis calendarios
// queda en Más opciones. En tableta y teléfono Mi día baja debajo del centro. Todo sale de datos que ya existen, los
// repasos que proyecta FSRS, lo que el alumno hizo y, con la bandera studentDates, las fechas que anotó. Con la bandera
// apagada no hay fechas, ni sus filtros, ni manera de agregar. Si la base ya guarda título, horas, color y pendientes, sale
// la semana con horas y las fechas se agregan, se abren y se arrastran ahí mismo. Si no, queda la sección de antes debajo del
// calendario. El Calendario del ENARM vive en CalendarScreen.tsx
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleHelp,
  Download,
  Ellipsis,
  Flag,
  Layers,
  ListFilter,
  Plus,
} from 'lucide-react';
import {
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled } from '@/config/featureFlags';
import {
  AGENDA_DAYS,
  agendaDays,
  DONE_CALENDAR,
  marksByDay,
  monthWeeks,
  REVIEWS_CALENDAR,
  showsCalendar,
  visibleMarks,
  weekOf,
  type DateSpan,
} from '@/engines/agenda';
import { icsOf, monthBounds, monthSummary, shiftMonth, yearMonthOf } from '@/engines/studyCalendar';
import { addDays, daysBetween, studyDayOf } from '@/engines/studyDay';
import { t } from '@/i18n/es-MX';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { landingLaneText } from '@/i18n/lanes/landing';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Kbd } from '@/ui/components/key-hint';
import { Menu, MenuItem } from '@/ui/components/menu';
import { SegmentedControl } from '@/ui/components/segmented';
import { SwitchField } from '@/ui/components/switch';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { LoadingState } from '@/ui/states/states';
import { useDecksAndCards } from '../decks/useDecksAndCards';
import { buildSnapshot } from '../home/snapshot';
import { useStudyDays } from '../progress/studyMarks';
import type { ReadySession } from '../shared/RequireSession';
import { useShortcuts } from '../shared/useShortcuts';
import { useUserEvents } from '../shared/useUserEvents';
import { AgendaView } from './AgendaView';
import { CALENDAR_TITLE_ID } from './calendarIds';
import {
  readCalendarPrefs,
  toggleCalendar,
  writeCalendarPrefs,
  type CalendarPrefs,
  type CalendarView,
} from './calendarPrefs';
import { calendarOptions, dateMarks, nameOf, nextMarks, type DateMark } from './dateMarks';
import type { DatePanelsHandle } from './DatePanels';
import { monthAndYear, shortDay } from './dayFormat';
import { itemsForDay, studyDoneLines } from './dayItems';
import { downloadIcs } from './downloadIcs';
import type { ImportantDatesHandle } from './ImportantDates';
import { MiniMonth } from './MiniMonth';
import { MonthView, type MonthDay } from './MonthView';
import { MyCalendars } from './MyCalendars';
import { MyDayPanel, type MyDay } from './MyDayPanel';
import { anchorAt } from './panelAnchor';
import type { DraftPiece, PieceActions } from './pieces';
import { reviewEvents } from './reviewExport';
import { monthOfDays } from './shownMonth';
import { useCalendarLoad } from './useCalendarLoad';
import { useDateActions } from './useDateActions';
import { canSaveDates, useStudentDates } from './useStudentDates';

// Las fechas importantes del alumno se bajan aparte y solo con la bandera studentDates
const ImportantDates = lazy(async () => ({
  default: (await import('./ImportantDates')).ImportantDates,
}));
// Lo del calendario nuevo también, cuando ya se sabe que la base lo guarda
const DatePanels = lazy(async () => ({ default: (await import('./DatePanels')).DatePanels }));
const WeekView = lazy(async () => ({ default: (await import('./WeekView')).WeekView }));

const base = t.calendar;
const text = studentCalendarText;
const dayText = landingLaneText.calendar.day;
const exportText = landingLaneText.calendar.export;
/** Días que proyecta la carga futura. Más allá no hay dato y la pantalla lo dice */
const FORECAST_DAYS = 60;
/** Lo que se usa mientras los mazos cargan. Es el mismo objeto siempre, para no recalcular */
const NO_CONTENT = { decks: [], cards: [] };
const NO_EVENTS: [] = [];
const UPCOMING = 4;
/** Con menos que esto a la vista, en px, Mi día no se alcanza a leer */
const DAY_PANEL_SEEN = 160;
const datesText = calendarDatesText;
const VIEWS: readonly { value: CalendarView; label: string }[] = [
  { value: 'month', label: text.view.month },
  { value: 'agenda', label: text.view.agenda },
];
const VIEWS_WITH_WEEK: typeof VIEWS = [
  { value: 'month', label: text.view.month },
  { value: 'week', label: datesText.week.view },
  { value: 'agenda', label: text.view.agenda },
];
/** Donde la semana cabe entera y el alta rápida puede abrirse junto al día */
const WIDE_QUERY = '(min-width: 40rem)';
/** En el teléfono la semana va de tres en tres */
const SHORT_WEEK = 3;

type OpenDialog = 'calendars' | 'export' | 'help' | null;

export function StudentCalendarScreen({ session }: { session: ReadySession }) {
  const { user, settings } = session;
  const events = useUserEvents(user.id);
  const content = useDecksAndCards();
  const today = studyDayOf(new Date(), user.timeZone);
  const [selected, setSelected] = useState(today);
  const [cursor, setCursor] = useState(() => yearMonthOf(today));
  /** El primer día de la agenda */
  const [from, setFrom] = useState(today);
  const [prefs, setPrefs] = useState(() => readCalendarPrefs(user.id));
  const [dialog, setDialog] = useState<OpenDialog>(null);
  // null mientras la sección de fechas no está montada. Sin ella no hay formulario que abrir
  const [datesForm, setDatesForm] = useState<ImportantDatesHandle | null>(null);
  const [panels, setPanels] = useState<DatePanelsHandle | null>(null);
  /** La fecha nueva mientras se escribe, punteada en el calendario */
  const [ghost, setGhost] = useState<DraftPiece | null>(null);
  const wide = useMediaQuery(WIDE_QUERY);
  const centerTitle = useRef<HTMLHeadingElement>(null);
  const dayPanel = useRef<HTMLDivElement>(null);

  // Otro día se lee desde el principio
  useEffect(() => {
    const panel = dayPanel.current;
    if (panel) panel.scrollTop = 0;
  }, [selected]);

  const load = useCalendarLoad(session, events ?? NO_EVENTS, content ?? NO_CONTENT, FORECAST_DAYS);
  const activity = useMemo(
    () => (events ? buildSnapshot({ events, user, settings, now: new Date() }).activity : null),
    [events, user, settings],
  );
  // Clases vistas y cuestionarios enviados por día, de las marcas de este dispositivo
  const studyDays = useStudyDays(user.id, user.timeZone);
  const datesOn = isFeatureEnabled('studentDates');
  const studentDates = useStudentDates(user, datesOn);
  const { details } = studentDates;
  /** La base guarda lo del calendario nuevo */
  const rich = datesOn && details === true;
  /** Todavía no se sabe. Ni se promete lo nuevo ni se enseña lo de antes para luego quitarlo */
  const unknown = datesOn && details === null && studentDates.loading;
  const dates = rich ? studentDates.entries : studentDates.dates;
  const marks = useMemo(() => dateMarks(dates), [dates]);
  const allMarks = useMemo(() => marksByDay(marks), [marks]);
  const options = useMemo(() => calendarOptions(dates), [dates]);
  const hidden = useMemo(() => new Set(prefs.hidden), [prefs.hidden]);
  // Con la bandera apagada no hay exámenes que dejar solos, aunque el navegador recuerde el interruptor
  const filter = useMemo(
    () => ({ hidden, onlyExams: datesOn && prefs.onlyExams }),
    [hidden, datesOn, prefs.onlyExams],
  );
  const shownMarks = useMemo(() => marksByDay(visibleMarks(marks, filter)), [marks, filter]);
  const forecast = useMemo(() => new Map((load?.days ?? []).map((day) => [day.day, day])), [load]);
  const counts = useMemo(
    () => new Map((load?.days ?? []).map((day) => [day.day, day.reviews + day.newCards])),
    [load],
  );

  const showsReviews = showsCalendar(filter, REVIEWS_CALENDAR);
  const showsDone = showsCalendar(filter, DONE_CALENDAR);
  const dayOf = useCallback(
    (day: string): MonthDay => {
      const own = shownMarks.get(day) ?? [];
      const done = showsDone && day <= today;
      const signals = done ? studyDays[day] : undefined;
      const notes = itemsForDay(day, {
        today,
        forecast: showsReviews ? forecast : new Map(),
        activity: showsDone ? (activity ?? {}) : {},
        study: showsDone ? studyDays : {},
        important: new Map([[day, own]]),
        sessions: new Map(),
        weeks: [],
        examDate: null,
        challenges: new Map(),
      }).map((item) => item.long);
      return {
        marks: own,
        scheduled: showsReviews && day >= today ? (counts.get(day) ?? 0) : 0,
        done: done ? (activity?.[day]?.cards ?? 0) : 0,
        studied: [
          ...(signals?.lesson ? [dayText.lessonShort] : []),
          ...(signals?.quiz ? [dayText.quizShort] : []),
        ],
        notes,
      };
    },
    [shownMarks, showsDone, showsReviews, studyDays, activity, forecast, counts, today],
  );

  const editable = rich && panels !== null && canSaveDates(studentDates);
  const dateActions = useDateActions(studentDates, (date) => {
    panels?.openEdit(date);
  });

  // La semana que quedó guardada espera a saber si la base la tiene, y si no abre en el mes
  const hasWeek = rich || (unknown && prefs.view === 'week');
  const view: CalendarView = prefs.view === 'week' && !hasWeek ? 'month' : prefs.view;
  const isAgenda = view === 'agenda';
  const weekDays = wide
    ? weekOf(from)
    : Array.from({ length: SHORT_WEEK }, (_, index) => addDays(from, index));
  const firstShown = weekDays[0] ?? from;
  const lastShown = weekDays.at(-1) ?? from;

  const change = (next: CalendarPrefs) => {
    setPrefs(next);
    writeCalendarPrefs(user.id, next);
  };
  const setView = (next: CalendarView) => {
    // Las vistas abren donde está el día elegido
    setCursor(yearMonthOf(selected));
    setFrom(selected);
    change({ ...prefs, view: next });
  };
  /** Elige un día y lleva el centro hacia él */
  const goTo = (day: string) => {
    setSelected(day);
    setCursor(yearMonthOf(day));
    const [first, last] =
      view === 'week' ? [firstShown, lastShown] : [from, addDays(from, AGENDA_DAYS - 1)];
    if (day < first || day > last) setFrom(day);
  };
  /** Elige un día para ver todo lo suyo. En una tableta Mi día está debajo del mes, y si no se ve baja hasta él */
  const showDay = (day: string) => {
    goTo(day);
    const panel = dayPanel.current;
    if (panel && panel.getBoundingClientRect().top > window.innerHeight - DAY_PANEL_SEEN) {
      panel.scrollIntoView({
        block: 'start',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
    }
  };
  /** Elige un día y solo mueve el centro si ahí no se ve. Así lo que se arrastra no cambia la página debajo de la mano */
  const reveal = (day: string) => {
    if (view === 'month' && monthWeeks(cursor).some((week) => week.includes(day))) setSelected(day);
    else goTo(day);
  };
  const goToday = () => {
    setSelected(today);
    setCursor(yearMonthOf(today));
    setFrom(today);
  };
  const move = (delta: 1 | -1) => {
    if (isAgenda) setFrom(addDays(from, delta * AGENDA_DAYS));
    else if (view === 'week') setFrom(addDays(from, delta * weekDays.length));
    else setCursor(shiftMonth(cursor.year, cursor.month, delta));
  };

  /** opener es a dónde regresa el foco al cerrar, si no es lo que se tocó */
  const addAt = (span: DateSpan, element: Element, opener = element) => {
    reveal(span.day);
    panels?.openNew(span, anchorAt(element, opener));
  };
  /** Desde un botón o con el teclado. Un día que ya pasó no es lo que se quiere anotar, así que va en hoy */
  const addOnDay = (element: Element, opener = element) => {
    const day = selected >= today ? selected : today;
    addAt({ day, startsAt: null, endsAt: null }, element, opener);
  };
  const pieces: PieceActions | null = rich
    ? {
        editable,
        open: (mark, element) => {
          panels?.openDetail(mark.id, anchorAt(element));
        },
        add: (span, element) => {
          addAt(span, element);
        },
        move: (mark, span) => {
          const { date } = mark;
          const name = nameOf(date);
          const stretched =
            span.day === date.day && span.startsAt === date.startsAt && span.startsAt !== null;
          const time =
            span.startsAt === null ? null : datesText.timeRange(span.startsAt, span.endsAt);
          reveal(span.day);
          dateActions.change(
            date,
            { day: span.day, startsAt: span.startsAt, endsAt: span.endsAt },
            stretched && time !== null
              ? datesText.toast.resized(name, time)
              : datesText.toast.moved(name, [shortDay(span.day), time].filter(Boolean).join(', ')),
          );
        },
        paint: ({ date }, color) => {
          dateActions.change(date, { color }, datesText.toast.painted(nameOf(date)));
        },
        edit: ({ date }, element) => {
          panels?.openEdit(date, { anchor: element && anchorAt(element) });
        },
        toggleDone: ({ date }) => {
          dateActions.setDone(date, date.doneAt === null);
        },
        remove: ({ date }) => {
          dateActions.remove(date);
        },
      }
    : null;

  const shortcut = (action: () => void) => () => {
    // El menú de una fecha tiene sus propias teclas
    if (document.querySelector('[role="menu"]') === null) action();
  };
  useShortcuts(
    {
      c: shortcut(() => {
        const title = document.getElementById(CALENDAR_TITLE_ID);
        // Se abre junto al título, y al cerrar el foco regresa a donde estaba
        const active = document.activeElement;
        if (editable && title) {
          addOnDay(title, active === null || active === document.body ? title : active);
        }
      }),
      m: shortcut(() => {
        setView('month');
      }),
      s: shortcut(() => {
        setView('week');
      }),
      a: shortcut(() => {
        setView('agenda');
      }),
      h: shortcut(goToday),
      z: shortcut(() => {
        if (editable) dateActions.undo();
      }),
    },
    rich && prefs.shortcuts !== false && dialog === null,
  );

  if (events === undefined || content === undefined || activity === null) {
    return (
      <>
        <ScreenHeader title={t.screens.calendar.title} />
        <LoadingState />
      </>
    );
  }

  const month = isAgenda
    ? yearMonthOf(from)
    : view === 'week'
      ? monthOfDays(weekDays, selected)
      : cursor;
  const bounds = monthBounds(month.year, month.month);
  const summary = monthSummary({
    ...month,
    today,
    forecast: counts,
    forecastEnd: load?.days.at(-1)?.day ?? null,
    sessions: new Map(),
  });
  const filtered = filter.onlyExams || options.some((option) => hidden.has(option.key));
  const arrows = isAgenda
    ? { prev: text.agendaPrev, next: text.agendaNext }
    : view !== 'week'
      ? { prev: base.prev, next: base.next }
      : wide
        ? { prev: datesText.week.prev, next: datesText.week.next }
        : { prev: datesText.week.prevDays, next: datesText.week.nextDays };

  const doneOn = (day: string): string[] =>
    day <= today ? studyDoneLines(activity[day], studyDays[day]) : [];
  const myDay = ((): MyDay => {
    const planned = selected >= today ? forecast.get(selected) : undefined;
    const has = planned !== undefined && planned.reviews + planned.newCards > 0;
    const done = doneOn(selected);
    // Un día sin nada dice por qué. Lejos del horizonte no hay dato, y decir que no hay carga sería afirmar algo que no se sabe
    const notice =
      selected < today
        ? done.length === 0
          ? base.detailNothingPast
          : null
        : selected === today
          ? done.length === 0
            ? base.detailNothingToday
            : null
          : has
            ? null
            : daysBetween(today, selected) > FORECAST_DAYS
              ? base.detailBeyond(FORECAST_DAYS)
              : load === null
                ? base.detailNoDecks
                : base.detailNoLoad;
    return {
      day: selected,
      marks: allMarks.get(selected) ?? [],
      done,
      planned: has ? planned : null,
      notice,
      canStart: selected === today && has,
    };
  })();
  const onAdd = ((): ((element: Element) => void) | null => {
    if (selected < today) return null;
    if (rich) return editable ? addOnDay : null;
    return datesForm !== null && canSaveDates(studentDates)
      ? () => {
          datesForm.openNew(selected);
        }
      : null;
  })();

  const reviewExport = reviewEvents(load?.days ?? [], today, {
    title: exportText.eventTitle,
    description: exportText.eventDescription,
  });
  const calendars = (bare: boolean) => (
    <MyCalendars
      bare={bare}
      options={options}
      hidden={hidden}
      onlyExams={datesOn ? prefs.onlyExams : null}
      hint={rich ? text.calendars.hintWeek : text.calendars.hint}
      onToggle={(key) => {
        change(toggleCalendar(prefs, key));
      }}
      onOnlyExams={(onlyExams) => {
        change({ ...prefs, onlyExams });
      }}
    />
  );
  const closeDialog = () => {
    setDialog(null);
  };
  const arrow = 'text-primary-ink';

  return (
    <>
      <ScreenHeader title={t.screens.calendar.title} />
      <div className="@container">
        <div className="animate-rise grid grid-cols-1 overflow-clip rounded-xl border border-line bg-surface @[56rem]:grid-cols-[minmax(0,1fr)_15.75rem] @[66rem]:grid-cols-[13rem_minmax(0,1fr)_15.75rem]">
          <div className="hidden border-r border-line @[66rem]:flex">
            <div
              className={cn(
                'flex min-w-0 flex-1 flex-col gap-5 self-start px-3 py-4',
                isAgenda && 'sticky top-0',
              )}
            >
              {editable ? (
                <Button
                  type="button"
                  variant="tint"
                  onClick={(event) => {
                    addOnDay(event.currentTarget);
                  }}
                >
                  <Plus aria-hidden />
                  {datesText.add}
                </Button>
              ) : null}
              <MiniMonth
                month={month}
                today={today}
                selected={selected}
                marks={shownMarks}
                onSelect={goTo}
                {...(view === 'week' ? { band: weekDays } : {})}
              />
              {calendars(false)}
            </div>
          </div>

          <section aria-labelledby={CALENDAR_TITLE_ID} className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 @[40rem]:px-4">
              {/* En el teléfono van dos renglones, el título con sus botones y luego Hoy con las vistas. En 320 px cabe hasta
                  septiembre. Si con la letra grande algo no cabe, baja de renglón. Lo que se parte es la barra, no las palabras */}
              <div className="flex min-w-0 flex-1 basis-full flex-wrap items-center @[40rem]:basis-auto @[40rem]:flex-nowrap">
                {/* Al cambiar de mes el lector de pantalla dice el nuevo, porque el foco se queda en el botón */}
                <h2
                  ref={centerTitle}
                  id={CALENDAR_TITLE_ID}
                  tabIndex={-1}
                  aria-live="polite"
                  aria-atomic="true"
                  className="min-w-min flex-1 basis-16 text-lg font-extrabold tracking-tight text-heading outline-none first-letter:uppercase @[20rem]:text-xl @[40rem]:basis-auto @[40rem]:text-3xl"
                >
                  {isAgenda
                    ? text.agenda.range(shortDay(from), shortDay(addDays(from, AGENDA_DAYS - 1)))
                    : view === 'week'
                      ? datesText.week.range(shortDay(firstShown), shortDay(lastShown))
                      : monthAndYear(bounds.first)}
                </h2>
                <div className="ml-auto flex shrink-0 items-center">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={arrow}
                    aria-label={arrows.prev}
                    onClick={() => {
                      move(-1);
                    }}
                  >
                    <ChevronLeft aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={arrow}
                    aria-label={arrows.next}
                    onClick={() => {
                      move(1);
                    }}
                  >
                    <ChevronRight aria-hidden />
                  </Button>
                  {/* Con la columna izquierda a la vista, agregar está ahí con su nombre */}
                  {editable ? (
                    <Button
                      type="button"
                      variant="tint"
                      size="icon"
                      className="@[20rem]:ml-1 @[66rem]:hidden"
                      aria-label={datesText.add}
                      onClick={(event) => {
                        addOnDay(event.currentTarget);
                      }}
                    >
                      <Plus aria-hidden />
                    </Button>
                  ) : null}
                  <Menu
                    trigger={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className={arrow}
                        aria-label={text.more}
                      >
                        <Ellipsis aria-hidden />
                      </Button>
                    }
                  >
                    <MenuItem
                      onSelect={() => {
                        setDialog('calendars');
                      }}
                    >
                      <ListFilter aria-hidden />
                      {text.calendars.title}
                    </MenuItem>
                    <MenuItem
                      onSelect={() => {
                        setDialog('export');
                      }}
                    >
                      <Download aria-hidden />
                      {text.exportItem}
                    </MenuItem>
                    <MenuItem
                      onSelect={() => {
                        setDialog('help');
                      }}
                    >
                      <CircleHelp aria-hidden />
                      {text.helpItem}
                    </MenuItem>
                  </Menu>
                </div>
              </div>
              <div className="flex min-w-0 flex-1 basis-full flex-wrap items-center gap-2 @[40rem]:flex-none @[40rem]:basis-auto @[40rem]:gap-3">
                <Button
                  type="button"
                  variant="light"
                  size="sm"
                  className="min-h-touch px-3.5 @[40rem]:min-h-10 pointer-coarse:min-h-touch"
                  onClick={goToday}
                >
                  {base.today}
                </Button>
                <div className="min-w-0 flex-1 basis-42 @[40rem]:flex-none @[40rem]:basis-auto">
                  <SegmentedControl
                    label={text.view.label}
                    options={hasWeek ? VIEWS_WITH_WEEK : VIEWS}
                    value={view}
                    onChange={setView}
                    className="flex flex-nowrap"
                    itemClassName="flex-1 px-1 pointer-coarse:min-h-touch @[40rem]:px-4"
                  />
                </div>
              </div>
            </div>

            {rich && (!studentDates.online || studentDates.failure !== null) ? (
              <div className="flex flex-wrap items-center gap-x-3 border-t border-line px-3 py-1 @[40rem]:px-4">
                <p
                  role={studentDates.online ? 'alert' : 'status'}
                  className="min-w-0 flex-1 basis-56 py-1 text-sm font-semibold"
                >
                  {studentDates.failure === null || !studentDates.online
                    ? studentDatesText.calendar.offline
                    : studentDatesText.calendar.loadFailed[studentDates.failure]}
                </p>
                {studentDates.online ? (
                  <Button
                    type="button"
                    variant="link"
                    className="px-0 text-sm"
                    onClick={studentDates.reload}
                  >
                    {studentDatesText.calendar.retry}
                  </Button>
                ) : null}
              </div>
            ) : null}
            {filtered ? (
              // Con la columna izquierda a la vista las casillas ya lo dicen
              <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-line px-3 @[40rem]:px-4 @[66rem]:hidden">
                <p className="text-sm text-fg-muted">
                  {filter.onlyExams ? text.filtered.onlyExams : text.filtered.some}
                </p>
                <Button
                  type="button"
                  variant="link"
                  className="px-0 text-sm"
                  onClick={() => {
                    change({ ...prefs, hidden: [], onlyExams: false });
                    // El renglón se va, y el foco pasa al título de lo que cambió
                    centerTitle.current?.focus();
                  }}
                >
                  {text.filtered.showAll}
                </Button>
              </div>
            ) : null}

            {isAgenda ? (
              <AgendaView
                days={agendaDays<DateMark>({
                  from,
                  marks: shownMarks,
                  scheduled: showsReviews ? counts : new Map(),
                  doneOn: showsDone ? doneOn : () => [],
                })}
                today={today}
                selected={selected}
                filtered={filtered}
                onSelect={setSelected}
                actions={pieces}
              />
            ) : view === 'week' ? (
              pieces ? (
                <Suspense fallback={<LoadingState />}>
                  <WeekView
                    days={weekDays}
                    today={today}
                    selected={selected}
                    timeZone={user.timeZone}
                    dayOf={dayOf}
                    onSelect={goTo}
                    actions={pieces}
                    draft={ghost}
                  />
                </Suspense>
              ) : (
                <LoadingState />
              )
            ) : (
              <MonthView
                month={cursor}
                today={today}
                selected={selected}
                busiest={showsReviews ? (summary.busiest?.day ?? null) : null}
                dayOf={dayOf}
                onSelect={goTo}
                onShow={showDay}
                actions={pieces}
                draft={ghost}
              />
            )}
          </section>

          {/* La línea es de la columna entera. Con muchas cosas en un día se recorre solo lo de adentro, para que el mes no se
              estire ni se vaya de la vista. La agenda es larga, así que ahí acompaña a lo que se lee */}
          <div className="min-w-0 border-t border-line @[56rem]:border-t-0 @[56rem]:border-l">
            <div
              ref={dayPanel}
              className={cn(
                'scroll-mt-20 [scrollbar-width:thin] @[56rem]:max-h-200 @[56rem]:overflow-y-auto',
                isAgenda && '@[56rem]:sticky @[56rem]:top-0 @[56rem]:max-h-[min(50rem,100dvh)]',
              )}
            >
              <MyDayPanel
                afterAgenda={isAgenda}
                today={today}
                info={myDay}
                onAdd={onAdd}
                actions={pieces}
                upcoming={nextMarks(marks, { today, selected, limit: UPCOMING })}
                month={{
                  day: bounds.first,
                  scheduled: summary.scheduled,
                  busiest: summary.busiest,
                  note:
                    load === null
                      ? // Si el día ya lo dijo, el mes no lo repite
                        myDay.notice === base.detailNoDecks
                        ? null
                        : base.detailNoDecks
                      : summary.forecastCovers
                        ? null
                        : base.month.partial(FORECAST_DAYS),
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {rich ? (
        <Suspense fallback={null}>
          <DatePanels
            key={user.id}
            ref={setPanels}
            state={studentDates}
            actions={dateActions}
            today={today}
            wide={wide}
            ghost={ghost}
            onDraft={setGhost}
            onSaved={reveal}
          />
        </Suspense>
      ) : unknown ? (
        <LoadingState label={studentDatesText.calendar.loading} />
      ) : datesOn ? (
        <Suspense fallback={<LoadingState label={studentDatesText.calendar.loading} />}>
          <ImportantDates
            key={user.id}
            ref={setDatesForm}
            state={studentDates}
            selected={selected}
            today={today}
          />
        </Suspense>
      ) : null}

      <Dialog
        open={dialog === 'calendars'}
        onClose={closeDialog}
        title={text.calendars.title}
        closeLabel={text.close}
      >
        {calendars(true)}
      </Dialog>
      <Dialog
        open={dialog === 'export'}
        onClose={closeDialog}
        title={exportText.title}
        closeLabel={text.close}
      >
        <p className="text-base text-fg-muted">
          {reviewExport.length === 0 ? exportText.empty : exportText.hint}
        </p>
        {reviewExport.length === 0 ? null : (
          <Button
            type="button"
            className="mt-4 h-auto w-full py-2 whitespace-normal"
            onClick={() => {
              downloadIcs(icsOf(reviewExport, new Date()), exportText.fileName);
            }}
          >
            <Download aria-hidden />
            {exportText.action}
          </Button>
        )}
      </Dialog>
      <Dialog
        open={dialog === 'help'}
        onClose={closeDialog}
        title={text.helpItem}
        closeLabel={text.close}
      >
        <div className="flex flex-col gap-4 text-base">
          <ul className="flex flex-col gap-2.5">
            <HelpRow icon={<Layers className="size-4" />}>{text.help.items.scheduled}</HelpRow>
            <HelpRow icon={<Check className="size-4" />}>{text.help.items.done}</HelpRow>
            {datesOn ? (
              <>
                <HelpRow icon={<Flag className="size-4" />}>{text.help.items.exam}</HelpRow>
                {rich ? (
                  <HelpRow icon={<Circle className="size-4" />}>{datesText.help.pending}</HelpRow>
                ) : null}
                <HelpRow icon={<CalendarDays className="size-4" />}>{text.help.items.date}</HelpRow>
              </>
            ) : null}
            <HelpRow icon={<span className="size-2 rounded-full bg-line-strong" />}>
              {text.help.items.dot}
            </HelpRow>
          </ul>
          <p>{landingLaneText.calendar.legend}</p>
          {rich ? (
            <ul className="flex list-disc flex-col gap-1.5 pl-5">
              <li>{datesText.help.day}</li>
              <li>{datesText.help.slot}</li>
              <li>{datesText.help.drag}</li>
              <li>{datesText.help.menu}</li>
            </ul>
          ) : null}
          <p className="text-fg-muted">{text.help.keyboard}</p>
          {rich ? (
            <section aria-labelledby="calendario-teclas" className="flex flex-col gap-2">
              <h3 id="calendario-teclas" className="text-base font-bold">
                {datesText.keys.title}
              </h3>
              <Keys rows={datesText.keys.onDate} />
              <SwitchField
                label={datesText.keys.enabled}
                hint={datesText.keys.enabledHint}
                checked={prefs.shortcuts !== false}
                onChange={(shortcuts) => {
                  change({ ...prefs, shortcuts });
                }}
              />
              {prefs.shortcuts === false ? null : <Keys rows={datesText.keys.list} />}
            </section>
          ) : null}
        </div>
      </Dialog>
    </>
  );
}

function Keys({ rows }: { rows: readonly (readonly [string, string])[] }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5">
      {rows.map(([key, what]) => (
        <Fragment key={key}>
          <dt>
            <Kbd>{key}</Kbd>
          </dt>
          <dd>{what}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

function HelpRow({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span aria-hidden className="grid size-5 shrink-0 place-items-center text-fg-muted">
        {icon}
      </span>
      <span>{children}</span>
    </li>
  );
}
