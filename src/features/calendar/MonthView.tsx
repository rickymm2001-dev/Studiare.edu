// El mes del Calendario de pregrado. Siete columnas del mismo ancho y sin ancho mínimo, así la semana completa se ve en
// cualquier pantalla. Con lugar, cada día trae sus tarjetas y sus fechas escritas. En una columna angosta trae el número y
// debajo marcas de color, y lo escrito está en Mi día. El nombre accesible de cada día dice siempre todo completo. En el
// calendario nuevo, con actions, cada fecha es un botón aparte que se abre, se arrastra a otro día y tiene su menú. Ahí, con
// ratón y lugar, un clic en el hueco de un día agrega algo y un clic en su número lo elige. Con el dedo o el teclado siempre
// se elige, y se agrega desde su botón
import { Check, Flag, Layers } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { monthWeeks, moveCalendarDay } from '@/engines/agenda';
import type { YearMonth } from '@/engines/studyCalendar';
import { t } from '@/i18n/es-MX';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { cn } from '@/ui/cn';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import { byWeight, type DateMark } from './dateMarks';
import { DatePiece, DraftChip } from './DatePiece';
import { longDay, monthAndYear } from './dayFormat';
import { linesFor, type DraftPiece, type PieceActions } from './pieces';
import { useCalendarDrag } from './useCalendarDrag';
import { usePieceKeys } from './usePieceKeys';

const text = t.calendar;
/** Cuántas píldoras caben en un día. Con más, la última dice cuántas faltan */
const MAX_PILLS = 3;
const MAX_DOTS = 3;
/** Un clic en el hueco de un día agrega ahí. El mes mide como mínimo lo que hace falta para que se vean sus fechas */
const ADDS_QUERY = '(min-width: 40rem) and (pointer: fine)';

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

const NOTHING: MonthDay = { marks: [], scheduled: 0, done: 0, studied: [], notes: [] };

/** Las píldoras de un día y cuántas se quedaron fuera */
function pillsOf({ marks, studied }: MonthDay, max: number) {
  const pills = [
    ...byWeight(marks).map((mark) => ({ key: mark.id, label: mark.title, mark })),
    ...studied.map((label) => ({ key: label, label, mark: null })),
  ];
  const shown = pills.length > max ? pills.slice(0, max - 1) : pills;
  return { shown, left: pills.length - shown.length };
}

export function MonthView({
  month,
  today,
  selected,
  busiest,
  dayOf,
  onSelect,
  onShow = onSelect,
  actions = null,
  draft = null,
}: {
  month: YearMonth;
  today: string;
  selected: string;
  /** El día del mes con más tarjetas, que se resalta */
  busiest: string | null;
  dayOf: (day: string) => MonthDay;
  onSelect: (day: string) => void;
  /** Elige un día para ver todo lo que trae */
  onShow?: (day: string) => void;
  /** Lo que se puede hacer con una fecha. null con la base de antes, y entonces solo se ven */
  actions?: PieceActions | null;
  /** La fecha nueva que se está escribiendo */
  draft?: DraftPiece | null;
}) {
  const clickAdds = useMediaQuery(ADDS_QUERY);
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
  const days = weeks.flat().map((day) => ({ day, info: dayOf(day) }));
  const infoOf = new Map(days.map(({ day, info }) => [day, info]));
  const marks = days.flatMap(({ info }) => info.marks);
  const markOf = (id: string) => marks.find((mark) => mark.id === id);
  const { drag, onPointerDown } = useCalendarDrag({
    root: table,
    enabled: actions?.editable === true,
    spanOf: (id) => markOf(id)?.date ?? null,
    onDrop: (id, span) => {
      const mark = markOf(id);
      if (mark) actions?.move(mark, span);
    },
  });
  const { onPieceKey, removePiece } = usePieceKeys({ root: table, marks, actions, byHour: false });
  const pieceActions = actions && { ...actions, remove: removePiece };

  const onKeyDown = (event: KeyboardEvent<HTMLTableElement>) => {
    if (onPieceKey(event)) return;
    const day = (event.target as HTMLElement).dataset.day;
    const next = day ? moveCalendarDay(day, event.key) : null;
    if (next === null) return;
    event.preventDefault();
    pendingFocus.current = next;
    onSelect(next);
  };

  return (
    // Junto a Mi día crece hasta donde él llega, y las semanas se reparten lo que sobra
    <div className="@container grid flex-1 pb-1.5 sm:pb-0">
      <table
        ref={table}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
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
                  data-drop={day}
                  className={cn(
                    'relative p-0 align-top @[36rem]:border-t @[36rem]:border-l @[36rem]:border-line @[36rem]:first:border-l-0',
                    !inMonth(day) && '@[36rem]:bg-canvas',
                    day === selected && '@[36rem]:shadow-[inset_0_0_0_2px_var(--color-indicator)]',
                    // El botón del día no cubre sus fechas, así que aquí responde el cuadro
                    pieceActions && drag === null && '@[36rem]:hover:bg-muted/60',
                    // A donde caería lo que se arrastra
                    drag?.span.day === day && 'bg-primary-soft @[36rem]:bg-primary-soft',
                  )}
                >
                  <DayButton
                    day={day}
                    info={infoOf.get(day) ?? NOTHING}
                    isToday={day === today}
                    isSelected={day === selected}
                    isBusiest={day === busiest}
                    isInMonth={inMonth(day)}
                    tabbable={day === tabbable}
                    onSelect={onSelect}
                    onAdd={
                      actions?.editable && clickAdds
                        ? (element) => {
                            actions.add({ day, startsAt: null, endsAt: null }, element);
                          }
                        : null
                    }
                    separate={pieceActions !== null}
                  />
                  {pieceActions ? (
                    <DayPieces
                      day={day}
                      info={infoOf.get(day) ?? NOTHING}
                      onShow={onShow}
                      actions={pieceActions}
                      draft={draft?.day === day ? draft : null}
                      dragging={drag?.id ?? null}
                    />
                  ) : null}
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
  onAdd,
  separate,
}: {
  day: string;
  info: MonthDay;
  isToday: boolean;
  isSelected: boolean;
  isBusiest: boolean;
  isInMonth: boolean;
  tabbable: boolean;
  onSelect: (day: string) => void;
  /** Agrega ahí con un clic en el hueco. null si un clic solo elige el día */
  onAdd: ((element: Element) => void) | null;
  /** Las fechas van fuera del botón, porque cada una es el suyo */
  separate: boolean;
}) {
  const { marks, scheduled, done, studied } = info;
  const { shown, left } = pillsOf(info, MAX_PILLS);
  const active = scheduled > 0 || done > 0 || studied.length > 0;
  return (
    <button
      type="button"
      data-day={day}
      tabIndex={tabbable ? 0 : -1}
      aria-pressed={isSelected}
      aria-current={isToday ? 'date' : undefined}
      aria-label={text.cellLabel(longDay(day), info.notes)}
      onClick={(event) => {
        // detail es 0 cuando el clic viene del teclado
        if (onAdd && event.detail > 0 && !isNumber(event.target)) onAdd(event.currentTarget);
        else onSelect(day);
      }}
      // El área que se toca cubre la celda entera, también cuando otro día de la semana la hace más alta
      className={cn(
        "flex min-h-12 w-full flex-col items-center gap-0.5 rounded-sm pt-1 text-left -outline-offset-2 after:absolute after:inset-0 after:content-[''] hover:bg-muted @[36rem]:items-stretch @[36rem]:gap-1 @[36rem]:rounded-none @[36rem]:p-1.5",
        separate
          ? '@[36rem]:min-h-9 @[36rem]:pb-1 @[36rem]:hover:bg-transparent'
          : '@[36rem]:min-h-22 @[42rem]:min-h-28',
      )}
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
          data-number
          className={cn(
            'grid size-7 shrink-0 place-items-center rounded-full text-base tabular-nums @[36rem]:size-6',
            isInMonth ? 'text-fg' : 'text-fg-muted',
            // Encima del área que cubre la celda, para que el clic sea suyo
            onAdd && 'relative z-1 hover:bg-primary-soft hover:text-heading',
            isToday && 'bg-primary-soft font-extrabold text-heading',
            isSelected &&
              'font-bold shadow-[inset_0_0_0_2px_var(--color-indicator)] @[36rem]:shadow-none',
          )}
        >
          {Number(day.slice(8))}
        </span>
      </span>
      <span aria-hidden className="flex h-3 items-center justify-center gap-0.5 @[36rem]:hidden">
        {byWeight(marks)
          .slice(0, MAX_DOTS)
          .map((mark) =>
            mark.exam ? (
              <span
                key={mark.id}
                className={cn('rounded-xs', SUBJECT_TONE_CLASSES[mark.tone].tile)}
              >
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
      {separate ? null : (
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
          {left > 0 ? <MorePills count={left} /> : null}
        </span>
      )}
    </button>
  );
}

const isNumber = (target: EventTarget): boolean =>
  target instanceof Element && target.closest('[data-number]') !== null;

const MorePills = ({ count }: { count: number }) => (
  <span className="px-1.5 text-sm font-semibold text-fg-muted">
    {studentCalendarText.moreMarks(count)}
  </span>
);

/** Las fechas de un día en el calendario nuevo, encima del botón del día. Lo demás deja pasar el clic al día */
function DayPieces({
  day,
  info,
  onShow,
  actions,
  draft,
  dragging,
}: {
  day: string;
  info: MonthDay;
  onShow: (day: string) => void;
  actions: PieceActions;
  draft: DraftPiece | null;
  /** La que se arrastra */
  dragging: string | null;
}) {
  const { shown, left } = pillsOf(info, draft ? MAX_PILLS - 1 : MAX_PILLS);
  const lines = linesFor(shown.length + (draft ? 1 : 0));
  return (
    <div className="pointer-events-none relative hidden min-h-13 flex-col gap-1 px-1 pb-1.5 @[36rem]:flex @[42rem]:min-h-19">
      {shown.map(({ key, label, mark }) =>
        mark ? (
          <span key={key} className="pointer-events-auto flex min-w-0">
            <DatePiece
              mark={mark}
              actions={actions}
              lines={lines}
              dragging={dragging === mark.id}
            />
          </span>
        ) : (
          <span
            key={key}
            aria-hidden
            className="flex min-w-0 items-center gap-1 rounded-sm bg-muted px-1 py-0.5 text-sm font-medium text-fg-muted"
          >
            <Check className="size-3 shrink-0" />
            <span className="truncate">{label}</span>
          </span>
        ),
      )}
      {draft ? <DraftChip draft={draft} lines={lines} /> : null}
      {left > 0 ? (
        // Los enseña en Mi día. Sin su propio botón, el clic era del día y abría el alta
        <button
          type="button"
          aria-label={calendarDatesText.moreOf(left, longDay(day))}
          onClick={() => {
            onShow(day);
          }}
          className="press pointer-events-auto flex min-h-6 items-center rounded-sm text-left -outline-offset-2 hover:bg-primary-soft pointer-coarse:min-h-touch"
        >
          <MorePills count={left} />
        </button>
      ) : null}
    </div>
  );
}
