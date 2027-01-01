// Lo que sigue. En computadora es una línea de cuatro semanas, con una barra por fecha que llega hasta su día, la sesión en
// vivo de cada semana y los repasos ya programados. En el teléfono, donde esa línea no se lee, es una lista por día. El
// lector de pantalla siempre recibe la lista
import {
  CalendarClock,
  CalendarDays,
  ChevronRight,
  Circle,
  Flag,
  Layers,
  Video,
} from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { DATE_TONE_CLASSES } from '@/features/calendar/dateTones';
import { EXPIRY_WARNING_DAYS } from '@/features/store/expiry';
import { coursePath } from '@/features/store/paths';
import { homeStudentLaneText } from '@/i18n/lanes/homeStudent';
import { supportLaneText } from '@/i18n/lanes/support';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { SkeletonRows } from '@/ui/components/skeleton';
import { NEUTRAL_TONE, SUBJECT_TONE_CLASSES } from '@/ui/tones';
import type { HomeDate } from './boardModel';
import {
  dayAndMonth,
  dayAndShortMonth,
  longDay,
  longWeekday,
  weekdayAndNumber,
  weekdayLetter,
} from './dayFormat';
import { DayTile } from './DayTile';
import type { Timeline, TimelineEntry } from './timelineModel';

const text = homeStudentLaneText.dates;

export type TimelineState = 'loading' | 'coursesFailed' | 'ready';

const isSoonExpiry = (date: HomeDate): boolean =>
  date.kind === 'expiry' && date.days <= EXPIRY_WARNING_DAYS;

const titleOf = (date: HomeDate): string =>
  date.kind === 'expiry' ? text.expiry(date.title) : date.title;

export function UpcomingTimeline({
  timeline,
  state,
  canAddDates,
  onRetryDates = null,
  inCard = null,
  className,
}: {
  timeline: Timeline;
  state: TimelineState;
  /** Si el alumno puede anotar fechas en su Calendario */
  canAddDates: boolean;
  /** No se pudieron leer sus fechas. Con esto las vuelve a pedir */
  onRetryDates?: (() => void) | null;
  /** La que ya va en la tarjeta del siguiente evento. En el teléfono queda justo arriba, así que aquí no se repite */
  inCard?: string | null;
  className?: string;
}) {
  const id = useId();
  const { entries, peak } = timeline;
  const dates = entries.flatMap((entry) => (entry.kind === 'date' ? [entry.date] : []));
  // El vencimiento cercano lleva a dónde ir, así que va a la vista en todos los tamaños y no se repite en la lista
  const expiring = dates.filter(isSoonExpiry);
  const listed = entries.filter((entry) => entry.kind !== 'date' || !isSoonExpiry(entry.date));
  return (
    <Card aria-labelledby={id} className={cn('flex min-w-0 flex-col gap-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1">
        <h2 id={id} className="m-0 text-lg font-bold text-fg">
          {text.title}
        </h2>
        {peak ? (
          <p aria-hidden className="m-0 ml-auto hidden text-sm text-fg-muted lg:block">
            {text.peak(weekdayAndNumber(peak.day))}
          </p>
        ) : null}
        <Link
          to={screenPath('calendar')}
          className="-my-2.5 inline-flex min-h-touch items-center gap-1 text-sm font-semibold text-primary-ink hover:underline lg:-my-1.5 lg:min-h-9"
        >
          {text.seeAll}
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </div>
      {entries.length > 0 ? (
        <>
          <Chart timeline={timeline} />
          {listed.length > 0 ? (
            <ul
              aria-label={text.listLabel}
              className="m-0 flex list-none flex-col gap-3 p-0 lg:sr-only"
            >
              {listed.map((entry) => (
                <EntryRow
                  key={entry.id}
                  entry={entry}
                  repeated={entry.id === inCard && listed.length > 1}
                />
              ))}
            </ul>
          ) : null}
          {expiring.length > 0 ? (
            // En el teléfono no hay línea arriba, así que sin lista la raya quedaría suelta bajo el título
            <div
              className={cn(
                'flex flex-col gap-2 border-line lg:border-t lg:pt-3',
                listed.length > 0 && 'border-t pt-3',
              )}
            >
              {expiring.map((date) => (
                <ExpiryNotice key={date.id} date={date} />
              ))}
            </div>
          ) : null}
        </>
      ) : null}
      {state === 'loading' && dates.length === 0 ? (
        <SkeletonRows label={homeStudentLaneText.loading} rows={3} rowClassName="h-6" />
      ) : null}
      {state === 'coursesFailed' ? (
        <p className="m-0 max-w-prose text-sm text-fg-muted">{text.coursesFailed}</p>
      ) : null}
      {onRetryDates ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="m-0 text-sm text-danger">
            {text.failed}
          </p>
          <Button variant="ghost" size="sm" className="max-lg:min-h-touch" onClick={onRetryDates}>
            {homeStudentLaneText.retry}
          </Button>
        </div>
      ) : state === 'ready' && dates.length === 0 ? (
        <p className="m-0 max-w-prose text-sm text-fg-muted">
          {canAddDates ? text.empty : text.emptyExpiry}
        </p>
      ) : null}
    </Card>
  );
}

function EntryRow({ entry, repeated }: { entry: TimelineEntry; repeated: boolean }) {
  const shown =
    entry.kind === 'session'
      ? {
          title: text.liveTitle(entry.session.course),
          line: text.liveLine(entry.session.time, entry.session.instructor),
          note: null,
          slug: null,
          tone: entry.session.tone,
        }
      : entry.kind === 'peak'
        ? {
            title: text.peakTitle,
            line: text.peakLine(entry.count),
            note: null,
            slug: null,
            tone: NEUTRAL_TONE,
          }
        : {
            title: titleOf(entry.date),
            line: text.withTime(text.days(entry.days), entry.date.time),
            note: entry.date.note,
            slug: entry.date.kind === 'expiry' ? entry.date.slug : null,
            tone: entry.date.tone,
          };
  return (
    <li className={cn('flex items-center gap-3', repeated && 'max-lg:hidden')}>
      <DayTile day={entry.day} top="month" className={DATE_TONE_CLASSES[shown.tone].tile} />
      <span className="flex min-w-0 flex-col">
        <span className="text-base font-semibold text-fg">{shown.title}</span>
        <span className="sr-only">{longDay(entry.day)}</span>
        <span className="text-sm break-words text-fg-muted">
          {text.withWeekday(longWeekday(entry.day), shown.line)}
        </span>
        {shown.note ? (
          <span className="text-sm break-words text-fg-muted">{shown.note}</span>
        ) : null}
      </span>
      {/* En computadora la lista solo se oye, y un enlace que no se ve no debe tomar el foco */}
      {shown.slug ? (
        <Link
          to={coursePath(shown.slug)}
          aria-label={text.seeCourseFor(entry.kind === 'date' ? entry.date.title : '')}
          className="ml-auto inline-flex min-h-touch shrink-0 items-center text-sm font-semibold text-primary-ink hover:underline lg:hidden"
        >
          {text.seeCourse}
        </Link>
      ) : null}
    </li>
  );
}

function ExpiryNotice({ date }: { date: HomeDate }) {
  return (
    <p className="m-0 flex items-start gap-2 text-sm text-fg-muted">
      <CalendarClock aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
      <span className="min-w-0">
        <strong className="font-semibold text-fg">{text.expiry(date.title)}</strong>{' '}
        <span>{text.expiryOn(longDay(date.day))}</span>{' '}
        <span className="font-semibold text-warning">{text.days(date.days)}.</span>{' '}
        <span>{text.buyAgain}</span>{' '}
        {date.slug ? (
          <Link
            to={coursePath(date.slug)}
            aria-label={text.seeCourseFor(date.title)}
            className="font-semibold whitespace-nowrap text-primary-ink underline underline-offset-4"
          >
            {text.seeCourse}
          </Link>
        ) : null}
      </span>
    </p>
  );
}

// ---------------------------------------------------------------------------------------------------
// La línea de cuatro semanas
// ---------------------------------------------------------------------------------------------------

const COLUMNS = 'grid grid-cols-[repeat(28,minmax(0,1fr))]';
/** Con menos días que estos el texto no cabe dentro de la barra y va a su derecha, donde sobra lugar */
const ROOM_INSIDE = 12;

function Row({
  label,
  icon,
  tall = false,
  children,
}: {
  label: string;
  icon: ReactNode;
  /** Trae un renglón más abajo, así que el nombre se alinea con el primero */
  tall?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'grid grid-cols-[11rem_minmax(0,1fr)] gap-3',
        tall ? 'items-start' : 'items-center',
      )}
    >
      <span
        title={label}
        className="flex min-h-6 min-w-0 items-center gap-2 text-sm font-semibold text-fg"
      >
        {icon}
        <span className="line-clamp-2 min-w-0 break-words">{label}</span>
      </span>
      <div className={cn(COLUMNS, 'relative items-center')}>{children}</div>
    </div>
  );
}

function Chart({ timeline }: { timeline: Timeline }) {
  const { days, weeks, todayIndex, bars, later, sessions, reviews, peak } = timeline;
  const most = peak?.count ?? 0;
  return (
    <div aria-hidden data-timeline className="hidden flex-col gap-2 lg:flex">
      <div className="grid grid-cols-[11rem_minmax(0,1fr)] gap-3">
        <span />
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-4">
            {weeks.map((week) => (
              <span
                key={week.from}
                className="truncate border-l border-line pl-2 text-xs font-semibold text-fg-muted"
              >
                {text.week(
                  week.from.slice(0, 7) === week.to.slice(0, 7)
                    ? String(Number(week.from.slice(8)))
                    : dayAndShortMonth(week.from),
                  dayAndShortMonth(week.to),
                )}
              </span>
            ))}
          </div>
          <div className={COLUMNS}>
            {days.map(({ day, past, today }) => (
              <span
                key={day}
                className="flex flex-col items-center text-xs text-fg-muted tabular-nums"
              >
                <span>{weekdayLetter(day)}</span>
                <span
                  className={cn(
                    'grid h-5 min-w-5 place-items-center rounded-full font-semibold',
                    today ? 'bg-primary text-primary-fg' : past ? null : 'text-fg',
                  )}
                >
                  {Number(day.slice(8))}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
      {bars.map(({ id, index, date }) => (
        <DateBar key={id} date={date} from={todayIndex} to={index} />
      ))}
      {sessions.map(({ session, indices }) => (
        <Row
          key={session.id}
          label={text.live(supportLaneText.weekday(session.weekday), session.time)}
          icon={<Video className="size-4 shrink-0 text-fg-muted" />}
        >
          {indices.map((index) => (
            <span
              key={index}
              style={{ gridColumn: index + 1 }}
              title={text.liveTitle(session.course)}
              className={cn(
                'row-start-1 grid size-5 place-items-center justify-self-center rounded-full',
                SUBJECT_TONE_CLASSES[session.tone].tile,
              )}
            >
              <Video className="size-3" />
            </span>
          ))}
        </Row>
      ))}
      {most > 0 ? (
        <Row label={text.reviews} icon={<Layers className="size-4 shrink-0 text-fg-muted" />}>
          {reviews.map((count, index) => {
            const day = days[index]?.day ?? '';
            return (
              <span
                key={day}
                title={count > 0 ? `${weekdayAndNumber(day)}, ${text.peakLine(count)}` : undefined}
                className="flex h-9 items-end justify-center"
              >
                {count > 0 ? (
                  <span
                    className={cn(
                      'w-3 rounded-t-sm',
                      day === peak?.day ? 'bg-heading' : 'bg-indicator',
                    )}
                    style={{ height: `${String(Math.max((count / most) * 100, 8))}%` }}
                  />
                ) : null}
              </span>
            );
          })}
        </Row>
      ) : null}
      {later.length > 0 ? (
        <div className="grid grid-cols-[11rem_minmax(0,1fr)] gap-3 text-sm text-fg-muted">
          <span className="font-semibold text-fg">{text.later}</span>
          <ul className="m-0 grid list-none grid-cols-2 gap-x-6 gap-y-1 p-0">
            {later.map((date) => (
              <li key={date.id} data-later className="flex min-w-0 flex-col break-words">
                <span>
                  {text.laterRow(
                    text.dayAndLeft(dayAndMonth(date.day), date.days),
                    date.kind === 'expiry' ? text.expiryShort(date.title) : date.title,
                  )}
                </span>
                {date.note ? <span className="line-clamp-2 text-xs">{date.note}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function DateBar({ date, from, to }: { date: HomeDate; from: number; to: number }) {
  const tone = DATE_TONE_CLASSES[date.tone];
  const expiry = date.kind === 'expiry';
  // Las mismas señas del Calendario, bandera en un examen y círculo en un pendiente
  const Icon = expiry ? CalendarClock : date.exam ? Flag : date.pending ? Circle : CalendarDays;
  const day = weekdayAndNumber(date.day);
  // Cuánto falta para un vencimiento lo dice su aviso de abajo
  const label = (
    <span className="truncate">
      {expiry ? text.expiryBar(day) : text.withTime(text.dayAndLeft(day, date.days), date.time)}
    </span>
  );
  const inside = to - from >= ROOM_INSIDE;
  return (
    <Row
      label={expiry ? text.expiryShort(date.title) : date.title}
      icon={<span className={cn('size-2.5 shrink-0 rounded-full', tone.solid)} />}
      tall={date.note !== null}
    >
      <span
        data-bar
        style={{ gridColumn: `${String(from + 1)} / ${String(to + 2)}` }}
        className={cn(
          // El ancho mínimo sostiene el icono cuando la fecha es de hoy o de mañana
          'row-start-1 flex h-6 min-w-7 items-center justify-end gap-1.5 rounded-full pr-1 text-xs font-semibold',
          inside && 'pl-2',
          tone.tile,
        )}
      >
        {inside ? label : null}
        <Icon className="size-4 shrink-0" />
      </span>
      {inside ? null : (
        <span
          style={{ gridColumn: `${String(to + 2)} / -1` }}
          className="row-start-1 flex min-w-0 pl-4 text-xs font-semibold text-fg"
        >
          {label}
        </span>
      )}
      {date.note ? (
        <span
          style={{ gridColumn: `${String(from + 1)} / -1` }}
          className="row-start-2 line-clamp-2 min-w-0 pt-0.5 pl-2 text-xs break-words text-fg-muted"
        >
          {date.note}
        </span>
      ) : null}
    </Row>
  );
}
