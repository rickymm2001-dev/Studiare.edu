// Mi día. El día elegido con todo lo suyo, sin importar los filtros, luego lo que sigue y la carga del mes. Agregar solo
// sale si el alumno puede guardar una fecha en ese momento
import { Check, ChevronRight, Layers, Plus } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { DayTile } from '@/features/home/student/DayTile';
import { startReviewState } from '@/features/review/reviewPreset';
import { t } from '@/i18n/es-MX';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import type { DateMark } from './dateMarks';
import { DATE_TONE_CLASSES } from './dateTones';
import {
  dayAndMonth,
  longDay,
  monthAndYear,
  monthName,
  weekdayAndNumber,
  weekdayName,
} from './dayFormat';
import { MarkLine } from './MarkLine';
import type { PieceActions } from './pieces';
import { removeFromRow, ROW_KEYS } from './rowKeys';

const text = studentCalendarText;

export interface MyDay {
  day: string;
  marks: readonly DateMark[];
  /** Lo hecho ese día, una línea por cosa */
  done: readonly string[];
  /** Repasos y nuevas de ese día. null si no hay */
  planned: { reviews: number; newCards: number } | null;
  /** Por qué no hay nada que contar, cuando no lo hay */
  notice: string | null;
  /** Hay tarjetas para hoy */
  canStart: boolean;
}

export function MyDayPanel({
  today,
  info,
  onAdd,
  upcoming,
  month,
  actions = null,
  afterAgenda = false,
}: {
  today: string;
  info: MyDay;
  /** null si no se puede agregar ese día, y entonces no se ofrece */
  onAdd: ((element: Element) => void) | null;
  upcoming: readonly { mark: DateMark; days: number }[];
  month: {
    /** Cualquier día del mes que está a la vista */
    day: string;
    scheduled: number;
    busiest: { day: string; count: number } | null;
    /** Lo que falta decir de la proyección */
    note: string | null;
  };
  /** Lo que se puede hacer con una fecha. null con la base de antes */
  actions?: PieceActions | null;
  /** Va con la agenda. Debajo de ella, en tableta y teléfono, el día y lo que sigue ya se leyeron y queda la carga del mes */
  afterAgenda?: boolean;
}) {
  const id = useId();
  const { day, marks, done, planned, notice, canStart } = info;
  const section = 'flex min-w-0 flex-col gap-3 border-line p-4';
  const heading = 'text-base font-bold';
  const alreadyRead = afterAgenda && '@max-[56rem]:hidden';
  return (
    // Debajo del mes en una tableta va en dos columnas, para que los botones no se estiren de lado a lado
    <div
      className={cn(
        'grid min-w-0 content-start',
        !afterAgenda && '@[40rem]:@max-[56rem]:grid-cols-2 @[40rem]:@max-[56rem]:content-stretch',
      )}
    >
      <section aria-labelledby={`${id}-dia`} className={cn(section, alreadyRead)}>
        <div className="flex items-center gap-3">
          <span aria-hidden className="text-6xl font-light text-primary-ink tabular-nums">
            {Number(day.slice(8))}
          </span>
          <span aria-hidden className="flex flex-col">
            <span className="text-base font-bold first-letter:uppercase">{weekdayName(day)}</span>
            <span className="text-sm text-fg-muted first-letter:uppercase">
              {day === today ? text.day.today(monthName(day)) : monthAndYear(day)}
            </span>
          </span>
          <h2 id={`${id}-dia`} className="sr-only">
            {text.day.title}
          </h2>
        </div>
        <div aria-live="polite" className="flex flex-col gap-3">
          <p className="sr-only">{longDay(day)}</p>
          {marks.length > 0 || done.length > 0 ? (
            // Con el dedo van más separadas, para que lo que se toca de una no quede sobre la otra
            <ul className={cn('flex flex-col gap-2.5', actions && 'pointer-coarse:gap-5')}>
              {marks.map((mark) => (
                <MarkLine key={mark.id} mark={mark} actions={actions} />
              ))}
              {done.map((line) => (
                <li key={line} className="flex items-start gap-2.5 text-base">
                  <span aria-hidden className="grid size-6 shrink-0 place-items-center">
                    <Check className="size-4 text-success" />
                  </span>
                  <span className="pt-0.5">{line}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {notice === null ? null : <p className="text-sm text-fg-muted">{notice}</p>}
          {planned ? (
            <div className="flex items-center gap-3">
              <span
                aria-hidden
                className="grid size-9 shrink-0 place-items-center rounded-md bg-primary-soft text-heading"
              >
                <Layers className="size-4" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-base font-bold">
                  {planned.reviews > 0
                    ? t.calendar.pills.reviews(planned.reviews)
                    : t.calendar.pills.newCards(planned.newCards)}
                </span>
                {planned.reviews > 0 && planned.newCards > 0 ? (
                  <span className="text-sm text-fg-muted">{text.day.andNew(planned.newCards)}</span>
                ) : null}
                {day > today ? (
                  <span className="text-sm text-fg-muted">{text.day.projected}</span>
                ) : null}
              </span>
            </div>
          ) : null}
        </div>
        {canStart ? (
          <Button asChild>
            <Link to={screenPath('review')} state={startReviewState()}>
              {t.calendar.detail.start}
              <ChevronRight aria-hidden />
            </Link>
          </Button>
        ) : null}
        {onAdd ? (
          <Button
            type="button"
            variant="tint"
            aria-label={text.day.add(dayAndMonth(day))}
            onClick={(event) => {
              onAdd(event.currentTarget);
            }}
          >
            <Plus aria-hidden />
            {/* El mes ya se lee arriba, y completo partía el botón en dos renglones */}
            {text.day.add(String(Number(day.slice(8))))}
          </Button>
        ) : null}
      </section>

      <div
        className={cn(
          'min-w-0 border-t border-line',
          afterAgenda
            ? '@max-[56rem]:border-t-0'
            : '@[40rem]:@max-[56rem]:border-t-0 @[40rem]:@max-[56rem]:border-l',
        )}
      >
        {upcoming.length > 0 ? (
          <section aria-labelledby={`${id}-sigue`} className={cn(section, alreadyRead)}>
            <h3 id={`${id}-sigue`} className={heading}>
              {text.next.title}
            </h3>
            <ul className="flex flex-col gap-3">
              {upcoming.map(({ mark, days }) => (
                <NextRow
                  key={mark.id}
                  mark={mark}
                  // Una fecha de otro mes dice el mes, porque con el día de la semana parece de este
                  otherMonth={mark.day.slice(0, 7) !== today.slice(0, 7)}
                  line={text.next.left(days)}
                  actions={actions}
                />
              ))}
            </ul>
          </section>
        ) : null}

        <section
          aria-labelledby={`${id}-mes`}
          className={cn(
            section,
            'gap-1.5',
            upcoming.length > 0 && 'border-t',
            afterAgenda && '@max-[56rem]:border-t-0',
          )}
        >
          <h3 id={`${id}-mes`} className={heading}>
            {t.calendar.month.title}
          </h3>
          <p className="text-base text-fg-muted">
            {month.scheduled > 0 ? (
              <>
                <strong className="font-bold text-fg">
                  {text.cardsScheduled(month.scheduled)}
                </strong>{' '}
                {text.month.scheduledIn(monthName(month.day))}
                {month.busiest
                  ? ` ${text.month.busiest(weekdayAndNumber(month.busiest.day), month.busiest.count)}`
                  : null}
              </>
            ) : (
              text.month.none(monthName(month.day))
            )}
          </p>
          {month.note === null ? null : <p className="text-sm text-fg-muted">{month.note}</p>}
        </section>
      </div>
    </div>
  );
}

function NextRow({
  mark,
  otherMonth,
  line,
  actions,
}: {
  mark: DateMark;
  otherMonth: boolean;
  line: string;
  /** null si la fecha solo se ve */
  actions: PieceActions | null;
}) {
  const { day, title, note, time, tone } = mark;
  const content = (
    <>
      <DayTile
        day={day}
        top={otherMonth ? 'month' : 'weekday'}
        className={DATE_TONE_CLASSES[tone].tile}
      />
      <span className="flex min-w-0 flex-col">
        <span className="text-base font-semibold break-words">{title}</span>
        <span className="sr-only">{longDay(day)}</span>
        {time === null ? null : <span className="text-sm text-fg-muted tabular-nums">{time}</span>}
        {note === null ? null : <span className="truncate text-sm text-fg-muted">{note}</span>}
        <span className="text-sm text-fg-muted">{line}</span>
      </span>
    </>
  );
  return (
    <li className="flex items-center gap-3">
      {actions ? (
        <button
          type="button"
          data-entry={mark.id}
          aria-haspopup="dialog"
          aria-keyshortcuts={actions.editable ? ROW_KEYS : undefined}
          onClick={(event) => {
            actions.open(mark, event.currentTarget);
          }}
          onKeyDown={(event) => {
            removeFromRow(event, mark, actions);
          }}
          className="-m-1.5 flex min-w-0 flex-1 items-center gap-3 rounded-md p-1.5 text-left -outline-offset-2 hover:bg-muted"
        >
          {content}
        </button>
      ) : (
        content
      )}
    </li>
  );
}
