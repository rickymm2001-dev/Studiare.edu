// El mes del Calendario de pregrado. Siete columnas del mismo ancho y sin ancho mínimo, así la semana completa se ve en
// cualquier pantalla. Con lugar, cada día trae sus tarjetas y sus fechas escritas. En una columna angosta trae el número y
// debajo marcas de color, y lo escrito está en Mi día. El nombre accesible de cada día dice siempre todo completo
import { Check, Flag, Layers } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { monthWeeks, moveCalendarDay } from '@/engines/agenda';
import type { YearMonth } from '@/engines/studyCalendar';
import { t } from '@/i18n/es-MX';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { cn } from '@/ui/cn';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import type { DateMark } from './dateMarks';
import { longDay, monthAndYear } from './dayFormat';

const text = t.calendar;
/** Cuántas píldoras caben en un día. Con más, la última dice cuántas faltan */
const MAX_PILLS = 3;
const MAX_DOTS = 3;

/** Lo que un día enseña, ya con los filtros puestos */
export interface MonthDay {
  marks: readonly DateMark[];
  /** Repasos y nuevas de hoy en adelante */
  scheduled: number;
  /** Tarjetas hechas */
  done: number;
  /** Clase y cuestionario, en corto */
  studied: readonly string[];
  /** Todo lo del día dicho completo */
  notes: readonly string[];
}

export function MonthView({
  month,
  today,
  selected,
  busiest,
  dayOf,
  onSelect,
}: {
  month: YearMonth;
  today: string;
  selected: string;
  /** El día del mes con más tarjetas, que se resalta */
  busiest: string | null;
  dayOf: (day: string) => MonthDay;
  onSelect: (day: string) => void;
}) {
  const table = useRef<HTMLTableElement>(null);
  // El día que recibe el foco cuando el teclado cambia de día, y quizá de mes
  const pendingFocus = useRef<string | null>(null);
  useEffect(() => {
    const day = pendingFocus.current;
    if (day === null) return;
    pendingFocus.current = null;
    table.current?.querySelector<HTMLButtonElement>(`[data-day="${day}"]`)?.focus();
  }, [selected, month.year, month.month]);

  const weeks = monthWeeks(month);
  const first = `${String(month.year).padStart(4, '0')}-${String(month.month).padStart(2, '0')}-01`;
  const inMonth = (day: string) => day.slice(0, 7) === first.slice(0, 7);
  // Solo un día entra con el tabulador. A los demás se llega con las flechas
  const tabbable = inMonth(selected) ? selected : first;

  const onKeyDown = (event: KeyboardEvent<HTMLTableElement>) => {
    const day = (event.target as HTMLElement).dataset.day;
    const next = day ? moveCalendarDay(day, event.key) : null;
    if (next === null) return;
    event.preventDefault();
    pendingFocus.current = next;
    onSelect(next);
  };

  return (
    <div className="@container">
      <table
        ref={table}
        onKeyDown={onKeyDown}
        className="w-full table-fixed border-separate border-spacing-0"
      >
        <caption className="sr-only">{text.gridLabel(monthAndYear(first))}</caption>
        <thead>
          <tr>
            {text.weekdaysLong.map((name) => (
              <th
                key={name}
                scope="col"
                abbr={name}
                className="px-0 pb-1.5 text-center text-sm font-semibold text-fg-muted @[36rem]:pr-2.5 @[36rem]:text-right"
              >
                <span aria-hidden className="inline-block uppercase @[36rem]:hidden">
                  {name.charAt(0)}
                </span>
                <span aria-hidden className="hidden first-letter:uppercase @[36rem]:inline-block">
                  {name.slice(0, 3)}
                </span>
                <span className="sr-only">{name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => (
                <td
                  key={day}
                  className={cn(
                    'relative p-0 align-top @[36rem]:border-t @[36rem]:border-l @[36rem]:border-line @[36rem]:first:border-l-0',
                    !inMonth(day) && '@[36rem]:bg-canvas',
                    day === selected && '@[36rem]:shadow-[inset_0_0_0_2px_var(--color-indicator)]',
                  )}
                >
                  <DayButton
                    day={day}
                    info={dayOf(day)}
                    isToday={day === today}
                    isSelected={day === selected}
                    isBusiest={day === busiest}
                    isInMonth={inMonth(day)}
                    tabbable={day === tabbable}
                    onSelect={onSelect}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DayButton({
  day,
  info,
  isToday,
  isSelected,
  isBusiest,
  isInMonth,
  tabbable,
  onSelect,
}: {
  day: string;
  info: MonthDay;
  isToday: boolean;
  isSelected: boolean;
  isBusiest: boolean;
  isInMonth: boolean;
  tabbable: boolean;
  onSelect: (day: string) => void;
}) {
  const { marks, scheduled, done, studied } = info;
  const pills = [
    ...marks.map((mark) => ({ key: mark.id, label: mark.title, mark })),
    ...studied.map((label) => ({ key: label, label, mark: null })),
  ];
  const shown = pills.length > MAX_PILLS ? pills.slice(0, MAX_PILLS - 1) : pills;
  const active = scheduled > 0 || done > 0 || studied.length > 0;
  return (
    <button
      type="button"
      data-day={day}
      tabIndex={tabbable ? 0 : -1}
      aria-pressed={isSelected}
      aria-current={isToday ? 'date' : undefined}
      aria-label={text.cellLabel(longDay(day), info.notes)}
      onClick={() => {
        onSelect(day);
      }}
      // El área que se toca cubre la celda entera, también cuando otro día de la semana la hace más alta
      className="flex min-h-12 w-full flex-col items-center gap-0.5 rounded-sm pt-1 text-left -outline-offset-2 after:absolute after:inset-0 after:content-[''] hover:bg-muted @[36rem]:min-h-22 @[36rem]:items-stretch @[36rem]:gap-1 @[36rem]:rounded-none @[36rem]:p-1.5 @[42rem]:min-h-28"
    >
      <span aria-hidden className="flex items-center justify-center gap-1 @[36rem]:justify-between">
        <span
          className={cn(
            'hidden min-w-0 items-center gap-1 text-sm tabular-nums @[36rem]:flex',
            isBusiest ? 'font-bold text-primary-ink' : 'text-fg-muted',
          )}
        >
          {scheduled > 0 ? (
            <>
              <Layers className="size-3.5 shrink-0" />
              {scheduled.toLocaleString('es-MX')}
            </>
          ) : done > 0 ? (
            <>
              <Check className="size-3.5 shrink-0" />
              {done.toLocaleString('es-MX')}
            </>
          ) : null}
        </span>
        <span
          className={cn(
            'grid size-7 shrink-0 place-items-center rounded-full text-base tabular-nums @[36rem]:size-6',
            isInMonth ? 'text-fg' : 'text-fg-muted',
            isToday && 'bg-primary-soft font-extrabold text-heading',
            isSelected &&
              'font-bold shadow-[inset_0_0_0_2px_var(--color-indicator)] @[36rem]:shadow-none',
          )}
        >
          {Number(day.slice(8))}
        </span>
      </span>
      <span aria-hidden className="flex h-3 items-center justify-center gap-0.5 @[36rem]:hidden">
        {marks.slice(0, MAX_DOTS).map((mark) =>
          mark.exam ? (
            <span key={mark.id} className={cn('rounded-xs', SUBJECT_TONE_CLASSES[mark.tone].tile)}>
              <Flag className="size-3" />
            </span>
          ) : (
            <span
              key={mark.id}
              className={cn('size-1.5 rounded-full', SUBJECT_TONE_CLASSES[mark.tone].solid)}
            />
          ),
        )}
        {marks.length === 0 && active ? (
          <span className="size-1.5 rounded-full bg-line-strong" />
        ) : null}
      </span>
      <span aria-hidden className="hidden flex-col gap-1 @[36rem]:flex">
        {shown.map(({ key, label, mark }) => (
          <span
            key={key}
            className={cn(
              'flex min-w-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-sm font-medium',
              mark ? SUBJECT_TONE_CLASSES[mark.tone].chip : 'bg-muted text-fg-muted',
              mark?.exam && 'font-bold',
            )}
          >
            {mark?.exam ? (
              <Flag className="size-3 shrink-0" />
            ) : mark ? (
              <span
                className={cn(
                  'size-1.5 shrink-0 rounded-full',
                  SUBJECT_TONE_CLASSES[mark.tone].solid,
                )}
              />
            ) : (
              <Check className="size-3 shrink-0" />
            )}
            <span className="truncate">{label}</span>
          </span>
        ))}
        {pills.length > shown.length ? (
          <span className="px-1.5 text-sm font-semibold text-fg-muted">
            {studentCalendarText.moreMarks(pills.length - shown.length)}
          </span>
        ) : null}
      </span>
    </button>
  );
}
