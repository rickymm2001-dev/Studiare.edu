// Mi día. El día elegido con todo lo suyo, sin importar los filtros, luego lo que sigue y la carga del mes. Agregar solo
// sale si el alumno puede guardar una fecha en ese momento
import { Check, ChevronRight, Flag, Layers, Plus } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { DayTile } from '@/features/home/student/DayTile';
import { t } from '@/i18n/es-MX';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import type { DateMark } from './dateMarks';
import {
  dayAndMonth,
  longDay,
  monthAndYear,
  monthName,
  weekdayAndNumber,
  weekdayName,
} from './dayFormat';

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
  busy,
  month,
}: {
  today: string;
  info: MyDay;
  /** null si no se puede agregar ese día, y entonces no se ofrece */
  onAdd: (() => void) | null;
  upcoming: readonly { mark: DateMark; days: number }[];
  /** El siguiente día con más tarjetas */
  busy: { day: string; count: number; days: number } | null;
  month: {
    /** Cualquier día del mes que está a la vista */
    day: string;
    scheduled: number;
    busiest: { day: string; count: number } | null;
    /** Lo que falta decir de la proyección */
    note: string | null;
  };
}) {
  const id = useId();
  const { day, marks, done, planned, notice, canStart } = info;
  const section = 'flex min-w-0 flex-col gap-3 border-line p-4';
  const heading = 'text-base font-bold';
  return (
    <div className="grid min-w-0 content-start @[56rem]:@max-[66rem]:auto-cols-fr @[56rem]:@max-[66rem]:grid-flow-col">
      <section aria-labelledby={`${id}-dia`} className={section}>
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
            <ul className="flex flex-col gap-2.5">
              {marks.map((mark) => (
                <li key={mark.id} className="flex items-start gap-2.5">
                  <span
                    aria-hidden
                    className={cn(
                      'grid size-6 shrink-0 place-items-center rounded-full',
                      SUBJECT_TONE_CLASSES[mark.tone].tile,
                    )}
                  >
                    {mark.exam ? (
                      <Flag className="size-3.5" />
                    ) : (
                      <span
                        className={cn('size-2 rounded-full', SUBJECT_TONE_CLASSES[mark.tone].solid)}
                      />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-base font-semibold break-words">{mark.title}</span>
                    {mark.note === null ? null : (
                      <span className="text-sm break-words text-fg-muted">{mark.note}</span>
                    )}
                  </span>
                </li>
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
              </span>
            </div>
          ) : null}
        </div>
        {canStart ? (
          <Button asChild>
            <Link to={screenPath('review')}>
              {t.calendar.detail.start}
              <ChevronRight aria-hidden />
            </Link>
          </Button>
        ) : null}
        {onAdd ? (
          <Button type="button" variant="tint" onClick={onAdd}>
            <Plus aria-hidden />
            {text.day.add(dayAndMonth(day))}
          </Button>
        ) : null}
      </section>

      {upcoming.length > 0 || busy ? (
        <section
          aria-labelledby={`${id}-sigue`}
          className={cn(
            section,
            'border-t @[56rem]:@max-[66rem]:border-t-0 @[56rem]:@max-[66rem]:border-l',
          )}
        >
          <h3 id={`${id}-sigue`} className={heading}>
            {text.next.title}
          </h3>
          <ul className="flex flex-col gap-3">
            {upcoming.map(({ mark, days }) => (
              <NextRow
                key={mark.id}
                day={mark.day}
                tile={SUBJECT_TONE_CLASSES[mark.tone].tile}
                title={mark.title}
                line={text.next.left(days)}
              />
            ))}
            {busy ? (
              <NextRow
                day={busy.day}
                tile="bg-muted text-fg-muted"
                title={text.next.busiest}
                line={`${text.cardsScheduled(busy.count)}. ${text.next.left(busy.days)}`}
              />
            ) : null}
          </ul>
        </section>
      ) : null}

      <section
        aria-labelledby={`${id}-mes`}
        className={cn(
          section,
          'gap-1.5 border-t @[56rem]:@max-[66rem]:border-t-0 @[56rem]:@max-[66rem]:border-l',
        )}
      >
        <h3 id={`${id}-mes`} className={heading}>
          {t.calendar.month.title}
        </h3>
        <p className="text-base text-fg-muted">
          {month.scheduled > 0 ? (
            <>
              <strong className="font-bold text-fg">{text.cardsScheduled(month.scheduled)}</strong>{' '}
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
  );
}

function NextRow({
  day,
  tile,
  title,
  line,
}: {
  day: string;
  tile: string;
  title: string;
  line: string;
}) {
  return (
    <li className="flex items-center gap-3">
      <DayTile day={day} className={tile} />
      <span className="flex min-w-0 flex-col">
        <span className="text-base font-semibold break-words">{title}</span>
        <span className="sr-only">{longDay(day)}</span>
        <span className="text-sm text-fg-muted">{line}</span>
      </span>
    </li>
  );
}
