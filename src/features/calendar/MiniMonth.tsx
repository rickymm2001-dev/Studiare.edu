// El calendario chico de la izquierda. Se hojea por su cuenta para brincar a un día lejano sin mover lo del centro, y al
// elegir un día el centro va hacia él. Cuando el centro cambia de mes, este lo sigue
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { monthWeeks, moveCalendarDay } from '@/engines/agenda';
import { shiftMonth, yearMonthOf, type YearMonth } from '@/engines/studyCalendar';
import { t } from '@/i18n/es-MX';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { cn } from '@/ui/cn';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import { byWeight, type DateMark } from './dateMarks';
import { longDay, monthAndYear } from './dayFormat';

const text = studentCalendarText.mini;
const NO_BAND: readonly string[] = [];

export function MiniMonth({
  month: initial,
  today,
  selected,
  marks,
  onSelect,
  band = NO_BAND,
}: {
  /** El mes del centro */
  month: YearMonth;
  today: string;
  selected: string;
  marks: ReadonlyMap<string, readonly DateMark[]>;
  onSelect: (day: string) => void;
  /** Los días que se ven al centro en la semana, con una franja de fondo */
  band?: readonly string[];
}) {
  const [month, setMonth] = useState(initial);
  const [followed, setFollowed] = useState(initial);
  /** Se hojeó con sus propias flechas. Si solo sigue al centro, el título del centro ya dice el mes */
  const [browsed, setBrowsed] = useState(false);
  if (followed.year !== initial.year || followed.month !== initial.month) {
    setFollowed(initial);
    setMonth(initial);
    setBrowsed(false);
  }
  const [focused, setFocused] = useState<string | null>(null);
  const table = useRef<HTMLTableElement>(null);
  useEffect(() => {
    if (focused === null) return;
    table.current?.querySelector<HTMLButtonElement>(`[data-mini-day="${focused}"]`)?.focus();
  }, [focused]);

  const first = `${String(month.year).padStart(4, '0')}-${String(month.month).padStart(2, '0')}-01`;
  const inMonth = (day: string) => day.slice(0, 7) === first.slice(0, 7);
  const tabbable =
    focused !== null && inMonth(focused) ? focused : inMonth(selected) ? selected : first;
  const move = (delta: number) => {
    setFocused(null);
    setBrowsed(true);
    setMonth(shiftMonth(month.year, month.month, delta));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTableElement>) => {
    const day = (event.target as HTMLElement).dataset.miniDay;
    const next = day ? moveCalendarDay(day, event.key) : null;
    if (next === null) return;
    event.preventDefault();
    if (!inMonth(next)) setMonth(yearMonthOf(next));
    setFocused(next);
  };
  const arrow =
    'press grid size-8 pointer-coarse:size-touch place-items-center rounded-full text-primary-ink hover:bg-primary-soft';

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-1 pl-1.5">
        <h2 className="text-sm font-bold first-letter:uppercase">{monthAndYear(first)}</h2>
        <p aria-live="polite" className="sr-only">
          {browsed ? monthAndYear(first) : ''}
        </p>
        <span className="flex">
          <button
            type="button"
            aria-label={text.prev}
            className={arrow}
            onClick={() => {
              move(-1);
            }}
          >
            <ChevronLeft aria-hidden className="size-4" />
          </button>
          <button
            type="button"
            aria-label={text.next}
            className={arrow}
            onClick={() => {
              move(1);
            }}
          >
            <ChevronRight aria-hidden className="size-4" />
          </button>
        </span>
      </div>
      <table ref={table} onKeyDown={onKeyDown} className="w-full table-fixed border-collapse">
        <caption className="sr-only">{text.label(monthAndYear(first))}</caption>
        <thead>
          <tr>
            {t.calendar.weekdaysLong.map((name) => (
              <th key={name} scope="col" abbr={name} className="p-0 text-xs font-medium">
                <span aria-hidden className="text-fg-muted uppercase">
                  {name.charAt(0)}
                </span>
                <span className="sr-only">{name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(month).map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const own = marks.get(day) ?? [];
                return (
                  <td
                    key={day}
                    className={cn(
                      // Los puntos van en este espacio, debajo del anillo del día elegido
                      'p-0 pb-1.5',
                      band.includes(day) &&
                        'bg-primary-soft/60 first:rounded-l-full last:rounded-r-full',
                    )}
                  >
                    <button
                      type="button"
                      data-mini-day={day}
                      tabIndex={day === tabbable ? 0 : -1}
                      aria-pressed={day === selected}
                      aria-current={day === today ? 'date' : undefined}
                      aria-label={t.calendar.cellLabel(
                        longDay(day),
                        own.map((mark) => mark.long),
                      )}
                      onClick={() => {
                        onSelect(day);
                      }}
                      className={cn(
                        'relative mx-auto grid size-6.5 place-items-center rounded-full text-sm tabular-nums hover:bg-muted',
                        inMonth(day) ? 'text-fg' : 'text-fg-muted',
                        day === today && 'bg-primary-soft font-extrabold text-heading',
                        day === selected &&
                          'font-bold shadow-[inset_0_0_0_2px_var(--color-indicator)]',
                      )}
                    >
                      {Number(day.slice(8))}
                      {own.length > 0 ? (
                        <span aria-hidden className="absolute -bottom-1.25 flex gap-0.5">
                          {byWeight(own)
                            .slice(0, 3)
                            .map((mark) => (
                              <span
                                key={mark.id}
                                className={cn(
                                  'size-1 rounded-full',
                                  SUBJECT_TONE_CLASSES[mark.tone].solid,
                                )}
                              />
                            ))}
                        </span>
                      ) : null}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
