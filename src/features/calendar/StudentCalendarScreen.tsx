// El Calendario de pregrado. Una sola superficie con tres zonas separadas por líneas finas. A la izquierda el calendario
// chico y Mis calendarios, al centro el mes o la agenda, y a la derecha Mi día con lo que sigue. En una laptop se va primero
// la columna izquierda, para que Mi día siga al lado del mes y tocar un día enseñe su detalle sin bajar. Mis calendarios
// queda en Más opciones. En tableta y teléfono Mi día baja debajo del centro. Todo sale de datos que ya existen, los
// repasos que proyecta FSRS, lo que el alumno hizo y, con la bandera studentDates, las fechas que anotó. Con la bandera
// apagada no hay fechas, ni sus filtros, ni manera de agregar. El Calendario del ENARM vive en CalendarScreen.tsx
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Download,
  Ellipsis,
  Flag,
  Layers,
  ListFilter,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled } from '@/config/featureFlags';
import {
  AGENDA_DAYS,
  agendaDays,
  DONE_CALENDAR,
  marksByDay,
  REVIEWS_CALENDAR,
  showsCalendar,
  upcomingMarks,
  visibleMarks,
} from '@/engines/agenda';
import { icsOf, monthBounds, monthSummary, shiftMonth, yearMonthOf } from '@/engines/studyCalendar';
import { addDays, daysBetween, studyDayOf } from '@/engines/studyDay';
import { t } from '@/i18n/es-MX';
import { landingLaneText } from '@/i18n/lanes/landing';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Menu, MenuItem } from '@/ui/components/menu';
import { SegmentedControl } from '@/ui/components/segmented';
import { LoadingState } from '@/ui/states/states';
import { useDecksAndCards } from '../decks/useDecksAndCards';
import { buildSnapshot } from '../home/snapshot';
import { useStudyDays } from '../progress/studyMarks';
import type { ReadySession } from '../shared/RequireSession';
import { useUserEvents } from '../shared/useUserEvents';
import { AgendaView } from './AgendaView';
import {
  readCalendarPrefs,
  toggleCalendar,
  writeCalendarPrefs,
  type CalendarPrefs,
  type CalendarView,
} from './calendarPrefs';
import { calendarOptions, dateMarks, type DateMark } from './dateMarks';
import { monthAndYear, shortDay } from './dayFormat';
import { itemsForDay, studyDoneLines } from './dayItems';
import { downloadIcs } from './downloadIcs';
import type { ImportantDatesHandle } from './ImportantDates';
import { MiniMonth } from './MiniMonth';
import { MonthView, type MonthDay } from './MonthView';
import { MyCalendars } from './MyCalendars';
import { MyDayPanel, type MyDay } from './MyDayPanel';
import { reviewEvents } from './reviewExport';
import { useCalendarLoad } from './useCalendarLoad';
import { canSaveDates, useStudentDates } from './useStudentDates';

// Las fechas importantes del alumno se bajan aparte y solo con la bandera studentDates
const ImportantDates = lazy(async () => ({
  default: (await import('./ImportantDates')).ImportantDates,
}));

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
const VIEWS = [
  { value: 'month', label: text.view.month },
  { value: 'agenda', label: text.view.agenda },
] as const;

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
  const centerTitle = useRef<HTMLHeadingElement>(null);

  const load = useCalendarLoad(session, events ?? NO_EVENTS, content ?? NO_CONTENT, FORECAST_DAYS);
  const activity = useMemo(
    () => (events ? buildSnapshot({ events, user, settings, now: new Date() }).activity : null),
    [events, user, settings],
  );
  // Clases vistas y cuestionarios enviados por día, de las marcas de este dispositivo
  const studyDays = useStudyDays(user.id, user.timeZone);
  const datesOn = isFeatureEnabled('studentDates');
  const studentDates = useStudentDates(user, datesOn);
  const marks = useMemo(() => dateMarks(studentDates.dates), [studentDates.dates]);
  const allMarks = useMemo(() => marksByDay(marks), [marks]);
  const options = useMemo(() => calendarOptions(studentDates.dates), [studentDates.dates]);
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

  if (events === undefined || content === undefined || activity === null) {
    return (
      <>
        <ScreenHeader title={t.screens.calendar.title} />
        <LoadingState />
      </>
    );
  }

  const isAgenda = prefs.view === 'agenda';
  const month = isAgenda ? yearMonthOf(from) : cursor;
  const bounds = monthBounds(month.year, month.month);
  const summary = monthSummary({
    ...month,
    today,
    forecast: counts,
    forecastEnd: load?.days.at(-1)?.day ?? null,
    sessions: new Map(),
  });
  const filtered = filter.onlyExams || options.some((option) => hidden.has(option.key));

  const change = (next: CalendarPrefs) => {
    setPrefs(next);
    writeCalendarPrefs(user.id, next);
  };
  const setView = (view: CalendarView) => {
    // Las dos vistas abren donde está el día elegido
    setCursor(yearMonthOf(selected));
    setFrom(selected);
    change({ ...prefs, view });
  };
  /** Elige un día y lleva el centro hacia él */
  const goTo = (day: string) => {
    setSelected(day);
    setCursor(yearMonthOf(day));
    if (day < from || day >= addDays(from, AGENDA_DAYS)) setFrom(day);
  };
  const move = (delta: 1 | -1) => {
    if (isAgenda) setFrom(addDays(from, delta * AGENDA_DAYS));
    else setCursor(shiftMonth(cursor.year, cursor.month, delta));
  };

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
  const canAdd = datesOn && datesForm !== null && canSaveDates(studentDates) && selected >= today;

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
          <div className="hidden flex-col gap-5 border-r border-line px-3 py-4 @[66rem]:flex">
            <MiniMonth
              month={month}
              today={today}
              selected={selected}
              marks={shownMarks}
              onSelect={goTo}
            />
            {calendars(false)}
          </div>

          <section aria-labelledby="calendario-centro" className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 @[40rem]:px-4">
              <div className="flex min-w-0 flex-1 basis-full items-center @[40rem]:basis-0">
                {/* Al cambiar de mes el lector de pantalla dice el nuevo, porque el foco se queda en el botón */}
                <h2
                  ref={centerTitle}
                  id="calendario-centro"
                  tabIndex={-1}
                  aria-live="polite"
                  aria-atomic="true"
                  className="min-w-0 flex-1 text-xl font-extrabold tracking-tight text-heading outline-none first-letter:uppercase @[40rem]:text-3xl"
                >
                  {isAgenda
                    ? text.agenda.range(shortDay(from), shortDay(addDays(from, AGENDA_DAYS - 1)))
                    : monthAndYear(bounds.first)}
                </h2>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={arrow}
                  aria-label={isAgenda ? text.agendaPrev : base.prev}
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
                  aria-label={isAgenda ? text.agendaNext : base.next}
                  onClick={() => {
                    move(1);
                  }}
                >
                  <ChevronRight aria-hidden />
                </Button>
              </div>
              <Button
                type="button"
                variant="light"
                size="sm"
                className="min-h-touch px-3.5 @[40rem]:min-h-10"
                onClick={() => {
                  setSelected(today);
                  setCursor(yearMonthOf(today));
                  setFrom(today);
                }}
              >
                {base.today}
              </Button>
              <div className="min-w-0 flex-1 @[40rem]:flex-none">
                <SegmentedControl
                  label={text.view.label}
                  options={VIEWS}
                  value={prefs.view}
                  onChange={setView}
                  className="flex flex-nowrap"
                  itemClassName="flex-1 px-1.5 @[40rem]:px-4"
                />
              </div>
              <Menu
                trigger={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={cn('-ml-2', arrow)}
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
              />
            ) : (
              <MonthView
                month={cursor}
                today={today}
                selected={selected}
                busiest={showsReviews ? (summary.busiest?.day ?? null) : null}
                dayOf={dayOf}
                onSelect={goTo}
              />
            )}
          </section>

          <div className="min-w-0 border-t border-line @[56rem]:border-t-0 @[56rem]:border-l">
            <MyDayPanel
              today={today}
              info={myDay}
              onAdd={
                canAdd
                  ? () => {
                      datesForm.openNew(selected);
                    }
                  : null
              }
              upcoming={upcomingMarks(marks, today, UPCOMING)}
              month={{
                day: bounds.first,
                scheduled: summary.scheduled,
                busiest: summary.busiest,
                note:
                  load === null
                    ? base.detailNoDecks
                    : summary.forecastCovers
                      ? null
                      : base.month.partial(FORECAST_DAYS),
              }}
            />
          </div>
        </div>
      </div>

      {datesOn ? (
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
                <HelpRow icon={<CalendarDays className="size-4" />}>{text.help.items.date}</HelpRow>
              </>
            ) : null}
            <HelpRow icon={<span className="size-2 rounded-full bg-line-strong" />}>
              {text.help.items.dot}
            </HelpRow>
          </ul>
          <p>{landingLaneText.calendar.legend}</p>
          <p className="text-fg-muted">{text.help.keyboard}</p>
        </div>
      </Dialog>
    </>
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
