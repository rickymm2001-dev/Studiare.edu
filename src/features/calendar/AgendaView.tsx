// La Agenda, cuatro semanas en una lista. Solo salen los días que traen algo. Tocar el día lo elige en Mi día
import { Check, Flag } from 'lucide-react';
import { agendaByMonth, type AgendaDay } from '@/engines/agenda';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { cn } from '@/ui/cn';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import type { DateMark } from './dateMarks';
import { longDay, monthAndYear, weekdayName } from './dayFormat';

const text = studentCalendarText.agenda;

export function AgendaView({
  days,
  today,
  selected,
  filtered,
  onSelect,
}: {
  days: readonly AgendaDay<DateMark>[];
  today: string;
  selected: string;
  /** Hay algún filtro puesto, y puede ser la razón de que no salga nada */
  filtered: boolean;
  onSelect: (day: string) => void;
}) {
  if (days.length === 0) {
    return (
      <p className="border-t border-line px-4 py-10 text-center text-base text-fg-muted">
        {filtered ? text.emptyFiltered : text.empty}
      </p>
    );
  }
  return (
    <section aria-label={text.label} className="@container">
      {agendaByMonth(days).map(({ month, days: rows }) => (
        <div key={month}>
          <h3 className="border-t border-line bg-muted px-4 py-1.5 text-sm font-semibold text-fg-muted first-letter:uppercase">
            {monthAndYear(`${month}-01`)}
          </h3>
          <ul>
            {rows.map((row) => (
              <li
                key={row.day}
                className={cn(
                  'flex flex-col border-t border-line px-2 py-2 @[32rem]:flex-row @[32rem]:gap-4',
                  row.day === selected && 'bg-primary-soft',
                )}
              >
                <button
                  type="button"
                  aria-pressed={row.day === selected}
                  aria-current={row.day === today ? 'date' : undefined}
                  aria-label={longDay(row.day)}
                  onClick={() => {
                    onSelect(row.day);
                  }}
                  className="flex min-h-touch shrink-0 items-center gap-3 rounded-md px-2 text-left hover:bg-muted @[32rem]:w-52"
                >
                  <span
                    className={cn(
                      'w-11 shrink-0 text-6xl font-light tabular-nums',
                      row.day === today ? 'text-primary-ink' : 'text-fg',
                    )}
                  >
                    {Number(row.day.slice(8))}
                  </span>
                  <span className="text-base font-bold first-letter:uppercase">
                    {row.day === today ? text.today(weekdayName(row.day)) : weekdayName(row.day)}
                  </span>
                </button>
                <ul className="flex min-w-0 flex-1 flex-col justify-center gap-2 px-2 py-1.5">
                  {row.marks.map((mark) => (
                    <li key={mark.id} className="flex items-start gap-2.5">
                      <span
                        aria-hidden
                        className={cn(
                          'grid size-5 shrink-0 place-items-center rounded-full',
                          SUBJECT_TONE_CLASSES[mark.tone].tile,
                        )}
                      >
                        {mark.exam ? (
                          <Flag className="size-3" />
                        ) : (
                          <span
                            className={cn(
                              'size-2 rounded-full',
                              SUBJECT_TONE_CLASSES[mark.tone].solid,
                            )}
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
                  {row.done.map((line) => (
                    <li key={line} className="flex items-start gap-2.5 text-base text-fg-muted">
                      <span aria-hidden className="grid size-5 shrink-0 place-items-center">
                        <Check className="size-3.5" />
                      </span>
                      {line}
                    </li>
                  ))}
                  {row.scheduled > 0 ? (
                    <li className="text-sm text-fg-muted">
                      {studentCalendarText.cardsScheduled(row.scheduled)}
                    </li>
                  ) : null}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
