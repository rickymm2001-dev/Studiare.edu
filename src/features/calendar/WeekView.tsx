// La semana con horas del calendario nuevo. Arriba los días, luego lo de todo el día y abajo la rejilla. En el teléfono caben
// tres días. Tocar un hueco abre el alta rápida a esa hora, y con ratón se dibuja el tramo arrastrando. Una fecha se mueve
// arrastrándola y se alarga desde su orilla de abajo. Con el teclado, las flechas recorren los días, y con el foco en una
// fecha, Alt y flechas la mueven. Se baja aparte, la primera vez que se pide
import { Check, Layers } from 'lucide-react';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  blockOf,
  clockOf,
  drawnSpan,
  hourRange,
  moveCalendarDay,
  type DateSpan,
} from '@/engines/agenda';
import { t } from '@/i18n/es-MX';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { cn } from '@/ui/cn';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import type { DateMark } from './dateMarks';
import { DatePiece, DraftChip } from './DatePiece';
import { DATE_TONE_CLASSES } from './dateTones';
import { longDay, shortWeekday } from './dayFormat';
import { KindMark } from './KindMark';
import type { MonthDay } from './MonthView';
import { linesFor, type DraftPiece, type PieceActions } from './pieces';
import { PieceMenu } from './PieceMenu';
import { dropAt, useCalendarDrag } from './useCalendarDrag';
import { PIECE_KEYS, usePieceKeys } from './usePieceKeys';
import { wallClock } from './wallClock';
import { stackBlocks, type Stacked } from './weekLayout';

const text = calendarDatesText.week;
/** El alto de una hora, en rem para que crezca con la letra. Media hora mide 24 px, lo mínimo para leerla y tocarla */
const HOUR_REM = 3;
/** Más bajo que esto no se lee */
const MIN_REM = 1.5;
/** Con el dedo ninguna fecha mide menos de una hora, que pasa de los 44 px que hacen falta para tocarla */
const TOUCH_QUERY = '(pointer: coarse)';
const TOUCH_MINUTES = 60;
/** Con ratón, lo que tiene que verse de una fecha antes de que otra pueda ir encima */
const TITLE_MINUTES = 30;
/** Cuánto se recorre a la derecha lo que va encima de otra */
const STEP_REM = 0.625;
/** Lo alto de un renglón. Es la letra chica con leading-[1.15], y así en una hora caben tres */
const LINE_REM = 0.8625;
/** Lo que ocupan la orilla y el aire de una fecha, de arriba abajo */
const EDGE_REM = 0.375;
/** Cuántos renglones de letra caben en esos minutos */
const linesIn = (minutes: number): number =>
  Math.max(1, Math.floor(((minutes / 60) * HOUR_REM - EDGE_REM) / LINE_REM));
/** Con estos renglones la hora va completa y puede ocupar dos. Con menos dice solo cuándo empieza */
const ROOM_FOR_RANGE = 4;
/** Desde estos renglones, en un carril muy angosto el texto va parado. Así se leen palabras y no letras sueltas */
const ROOM_UPRIGHT = 3;
/** Un renglón parado, el título o la hora, que se corta con puntos al llegar abajo */
const UPRIGHT_LINE =
  '@max-[3.25rem]:block @max-[3.25rem]:max-h-full @max-[3.25rem]:truncate @max-[3.25rem]:px-0';
const CLAMP = ['line-clamp-1', 'line-clamp-2', 'line-clamp-3'] as const;
/** Si la semana no trae nada con hora, la rejilla abre aquí */
const OPENS_AT = 8;
const columns = (days: number): CSSProperties => ({
  gridTemplateColumns: `3.375rem repeat(${String(days)}, minmax(0, 1fr))`,
});

export function WeekView({
  days,
  today,
  selected,
  timeZone,
  dayOf,
  onSelect,
  actions,
  draft,
}: {
  /** Siete días, o tres en el teléfono */
  days: readonly string[];
  today: string;
  selected: string;
  timeZone: string;
  dayOf: (day: string) => MonthDay;
  onSelect: (day: string) => void;
  actions: PieceActions;
  /** La fecha nueva que se está escribiendo */
  draft: DraftPiece | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const firstDay = days[0] ?? today;
  const now = useNow(timeZone);
  const infos = days.map((day) => ({ day, info: dayOf(day) }));
  const marks = infos.flatMap(({ info }) => info.marks);
  const markOf = (id: string) => marks.find((mark) => mark.id === id);
  const spans: DateSpan[] = [...marks.map((mark) => mark.date), ...(draft ? [draft] : [])];
  const hours = hourRange(spans.flatMap((span) => blockOf(span) ?? []));

  const { drag, onPointerDown } = useCalendarDrag({
    root,
    enabled: actions.editable,
    hours,
    spanOf: (id) => markOf(id)?.date ?? null,
    onDrop: (id, span) => {
      const mark = markOf(id);
      if (mark) actions.move(mark, span);
    },
    onDraw: (span) => {
      if (root.current) actions.add(span, root.current);
    },
  });
  const { onPieceKey, removePiece } = usePieceKeys({ root, marks, actions, byHour: true });
  const pieceActions = { ...actions, remove: removePiece };
  /** Dónde se pinta ahora. La que se arrastra ya va en su lugar nuevo */
  const placed = marks.map((mark) => ({
    mark,
    span: drag?.id === mark.id ? drag.span : mark.date,
  }));
  const drawing = drag !== null && drag.id === null ? drag.span : null;

  // Al abrir otra semana, la rejilla empieza un poco antes de lo primero que trae
  const openHours = useEffectEvent(() => {
    const box = scroller.current;
    if (!box) return;
    const starts = spans.flatMap((span) => blockOf(span)?.start ?? []);
    const first = starts.length > 0 ? Math.min(...starts) / 60 : OPENS_AT;
    box.scrollTop = ((first - 0.5 - hours.from) / (hours.to - hours.from)) * box.scrollHeight;
  });
  useEffect(() => {
    openHours();
  }, [firstDay, days.length]);
  useEffect(() => {
    const day = pendingFocus.current;
    if (day === null) return;
    pendingFocus.current = null;
    root.current?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus();
  }, [selected, firstDay]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (onPieceKey(event)) return;
    const day = (event.target as HTMLElement).dataset.day;
    const next = day ? moveCalendarDay(day, event.key) : null;
    if (next === null) return;
    event.preventDefault();
    pendingFocus.current = next;
    onSelect(next);
  };
  const tabbable = days.includes(selected) ? selected : firstDay;
  const column = 'min-w-0 border-l border-line';
  const gutter = 'pr-1.5 text-right text-xs text-fg-muted';

  return (
    <section
      ref={root}
      aria-label={text.label}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className="flex flex-1 flex-col select-none"
    >
      <div
        className="grid overflow-y-hidden [scrollbar-gutter:stable] [scrollbar-width:thin]"
        style={columns(days.length)}
      >
        <span />
        {infos.map(({ day, info }) => (
          <button
            key={day}
            type="button"
            data-day={day}
            tabIndex={day === tabbable ? 0 : -1}
            aria-pressed={day === selected}
            aria-current={day === today ? 'date' : undefined}
            aria-label={[longDay(day), ...info.notes].join('. ')}
            onClick={() => {
              onSelect(day);
            }}
            className="flex min-h-touch min-w-0 items-center justify-center gap-1.5 rounded-md text-base text-fg-muted -outline-offset-2 hover:bg-muted"
          >
            <span aria-hidden className="inline-block first-letter:uppercase">
              {shortWeekday(day)}
            </span>
            <span
              aria-hidden
              className={cn(
                'grid size-7 place-items-center rounded-full text-base text-fg tabular-nums',
                day === today && 'bg-primary-soft font-extrabold text-heading',
                day === selected && 'font-bold shadow-[inset_0_0_0_2px_var(--color-indicator)]',
              )}
            >
              {Number(day.slice(8))}
            </span>
          </button>
        ))}
      </div>

      <div
        className="grid overflow-y-hidden border-y border-line [scrollbar-gutter:stable] [scrollbar-width:thin]"
        style={columns(days.length)}
      >
        <span aria-hidden className={cn(gutter, 'py-1.5')}>
          {calendarDatesText.allDay}
        </span>
        {infos.map(({ day, info }) => (
          <AllDayCell
            key={day}
            day={day}
            info={info}
            marks={placed.filter(({ span }) => span.day === day && span.startsAt === null)}
            actions={pieceActions}
            draft={draft?.day === day && draft.startsAt === null ? draft : null}
            dragging={drag?.id ?? null}
            isTarget={drag?.span.day === day && drag.span.startsAt === null}
            className={column}
          />
        ))}
      </div>

      {/* Se puede recorrer con el teclado aunque la semana no traiga nada */}
      <div
        ref={scroller}
        data-scroller
        role="group"
        aria-label={text.hours}
        tabIndex={0}
        // También en el teléfono tiene tope, para que los días no se vayan de la vista y la semana abra donde empieza lo suyo.
        // Junto a Mi día crece hasta donde él llega, y no queda un hueco abajo
        className="max-h-[56dvh] overflow-y-auto -outline-offset-2 [scrollbar-gutter:stable] [scrollbar-width:thin] sm:max-h-136 @[56rem]:max-h-none @[56rem]:flex-[1_1_34rem]"
      >
        <div
          className="relative grid"
          style={{
            ...columns(days.length),
            height: `${String((hours.to - hours.from) * HOUR_REM)}rem`,
          }}
        >
          <HourLines from={hours.from} to={hours.to} />
          {days.map((day) => (
            <DayColumn
              key={day}
              day={day}
              hours={hours}
              marks={placed.filter(({ span }) => span.day === day && span.startsAt !== null)}
              actions={pieceActions}
              draft={draft?.day === day && draft.startsAt !== null ? draft : null}
              drawing={drawing?.day === day ? drawing : null}
              dragging={drag?.id ?? null}
              now={now.day === day ? now.minutes : null}
              className={cn(column, day === today && 'bg-primary-soft/40')}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

interface Placed {
  mark: DateMark;
  span: DateSpan;
}

function AllDayCell({
  day,
  info,
  marks,
  actions,
  draft,
  dragging,
  isTarget,
  className,
}: {
  day: string;
  info: MonthDay;
  marks: readonly Placed[];
  actions: PieceActions;
  draft: DraftPiece | null;
  dragging: string | null;
  isTarget: boolean;
  className: string;
}) {
  const { scheduled, done } = info;
  const lines = linesFor(marks.length + (draft ? 1 : 0));
  return (
    // El hueco se toca para agregar ahí. Con el teclado eso es la tecla C o el botón de agregar, así que no lleva foco
    <div
      data-drop={day}
      data-drop-at="allDay"
      onClick={(event) => {
        if (!actions.editable || !isGap(event)) return;
        actions.add({ day, startsAt: null, endsAt: null }, event.currentTarget);
      }}
      className={cn(
        className,
        '@container flex min-h-9 flex-col gap-1 px-1 pt-1 pb-2',
        isTarget && 'bg-primary-soft',
      )}
    >
      {marks.map(({ mark }) => (
        <DatePiece
          key={mark.id}
          mark={mark}
          actions={actions}
          lines={lines}
          dragging={dragging === mark.id}
        />
      ))}
      {draft ? <DraftChip draft={draft} lines={lines} /> : null}
      {scheduled > 0 ? (
        <DayCount icon={<Layers />} count={scheduled} words={text.cards(scheduled)} />
      ) : done > 0 ? (
        <DayCount icon={<Check />} count={done} words={t.calendar.done(done)} />
      ) : null}
    </div>
  );
}

/** Las tarjetas de un día. Con palabras si caben y, en una columna muy angosta, el número. El botón del día las dice completas */
function DayCount({ icon, count, words }: { icon: ReactNode; count: number; words: string }) {
  return (
    <span
      aria-hidden
      className="flex items-start gap-1 text-sm text-fg-muted tabular-nums [&_svg]:mt-0.5 [&_svg]:size-3.5 [&_svg]:shrink-0"
    >
      {icon}
      <span className="@[5rem]:hidden">{count.toLocaleString('es-MX')}</span>
      <span className="hidden @[5rem]:inline">{words}</span>
    </span>
  );
}

/** Si el clic cayó en un hueco. El menú de una fecha se pinta en otra parte y sus clics también llegan aquí */
const isGap = (event: MouseEvent<HTMLElement>): boolean =>
  event.target instanceof Element &&
  event.currentTarget.contains(event.target) &&
  event.target.closest('[data-piece]') === null;

function HourLines({ from, to }: { from: number; to: number }) {
  const inner = Array.from({ length: to - from - 1 }, (_, index) => from + 1 + index);
  return (
    <div aria-hidden className="relative">
      {inner.map((hour) => (
        <span
          key={hour}
          style={{ top: `${String((hour - from) * HOUR_REM)}rem` }}
          className="absolute right-1.5 -translate-y-1/2 text-xs whitespace-nowrap text-fg-muted tabular-nums"
        >
          {calendarDatesText.timeRange(clockOf(hour * 60), null)}
        </span>
      ))}
    </div>
  );
}

function DayColumn({
  day,
  hours,
  marks,
  actions,
  draft,
  drawing,
  dragging,
  now,
  className,
}: {
  day: string;
  hours: { from: number; to: number };
  marks: readonly Placed[];
  actions: PieceActions;
  draft: DraftPiece | null;
  /** El tramo que se está dibujando */
  drawing: DateSpan | null;
  dragging: string | null;
  /** Los minutos de ahora, si es este día */
  now: number | null;
  className: string;
}) {
  const touch = useMediaQuery(TOUCH_QUERY);
  const least = touch ? TOUCH_MINUTES : 0;
  // El acomodo sale de lo que mide cada una, para que al hacerla más alta no tape la que sigue. Con el dedo, lo que queda a
  // la vista de la de abajo mide una hora
  const placed = stackBlocks(
    marks.flatMap(({ mark, span }) => {
      const block = blockOf(span);
      if (!block) return [];
      const { start, end } = block;
      return [{ item: { mark, span }, start, end: Math.max(end, start + least) }];
    }),
    touch ? TOUCH_MINUTES : TITLE_MINUTES,
  );
  const top = (minutes: number) => `${String((minutes / 60 - hours.from) * HOUR_REM)}rem`;
  const frame = (span: DateSpan): CSSProperties => {
    const block = blockOf(span);
    if (!block) return {};
    return {
      top: top(block.start),
      height: `${String(Math.max((Math.max(block.end - block.start, least) / 60) * HOUR_REM, MIN_REM))}rem`,
    };
  };
  return (
    // Lo mismo que el renglón de todo el día. Es un atajo con el puntero
    <div
      data-drop={day}
      data-drop-at="hours"
      onClick={(event) => {
        const box = event.currentTarget;
        if (!actions.editable || !isGap(event) || !box.parentElement) return;
        const spot = dropAt(box.parentElement, event.clientX, event.clientY, hours);
        if (typeof spot?.at === 'number') actions.add(drawnSpan(day, spot.at, spot.at), box);
      }}
      className={cn('relative', className)}
    >
      {Array.from({ length: hours.to - hours.from - 1 }, (_, index) => (
        <span
          key={index}
          aria-hidden
          style={{ top: `${String((index + 1) * HOUR_REM)}rem` }}
          className="pointer-events-none absolute inset-x-0 h-px bg-line"
        />
      ))}
      {placed.map((block) => (
        <HourPiece
          key={block.item.mark.id}
          block={block}
          style={{
            ...frame(block.item.span),
            left: `calc(${across(block, block.lane)} + 2px)`,
            width: `calc((100% - ${step(block)}) / ${String(block.lanes)} - 4px)`,
          }}
          actions={actions}
          dragging={dragging === block.item.mark.id}
        />
      ))}
      {drawing ? (
        <span
          aria-hidden
          style={frame(drawing)}
          className="pointer-events-none absolute inset-x-0.5 z-10 rounded-md border border-dashed border-indicator bg-primary-soft px-1.5 py-1 text-sm font-semibold text-heading tabular-nums"
        >
          {drawing.startsAt === null
            ? null
            : calendarDatesText.timeRange(drawing.startsAt, drawing.endsAt)}
        </span>
      ) : null}
      {draft ? (
        <span
          data-draft
          aria-hidden
          style={frame(draft)}
          className={cn(
            'pointer-events-none absolute inset-x-0.5 z-10 flex flex-col overflow-hidden rounded-md border border-dashed bg-surface px-1.5 py-0.5 text-sm text-fg',
            DATE_TONE_CLASSES[draft.tone].border,
          )}
        >
          <span className="truncate font-semibold">{draft.title}</span>
          {draft.startsAt === null ? null : (
            <span className="truncate tabular-nums">
              {calendarDatesText.timeRange(draft.startsAt, draft.endsAt)}
            </span>
          )}
        </span>
      ) : null}
      {now !== null && now >= hours.from * 60 && now < hours.to * 60 ? (
        <span
          aria-hidden
          style={{ top: top(now) }}
          className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-indicator before:absolute before:-top-0.75 before:-left-1 before:size-2 before:rounded-full before:bg-indicator before:content-['']"
        />
      ) : null}
    </div>
  );
}

const step = ({ depth }: Stacked<Placed>): string => `${String(depth * STEP_REM)}rem`;
/** A cuánto de la izquierda empieza un carril */
const across = (block: Stacked<Placed>, lane: number): string =>
  `${step(block)} + (100% - ${step(block)}) * ${String(lane / block.lanes)}`;

function HourPiece({
  block,
  style,
  actions,
  dragging,
}: {
  block: Stacked<Placed>;
  style: CSSProperties;
  actions: PieceActions;
  dragging: boolean;
}) {
  const { mark, span } = block.item;
  const { done = false, exam, tone, title, date } = mark;
  const tones = DATE_TONE_CLASSES[tone];
  const time =
    span.startsAt === null ? null : calendarDatesText.timeRange(span.startsAt, span.endsAt);
  const lines = linesIn(block.seen);
  // La hora tiene su lugar antes que el título. Si solo cabe un renglón va detrás de él, por si sobra
  const flows = lines === 1;
  const whole = lines >= ROOM_FOR_RANGE;
  const upright = lines >= ROOM_UPRIGHT;
  return (
    <PieceMenu mark={mark} actions={actions}>
      <button
        type="button"
        data-piece={mark.id}
        aria-haspopup="dialog"
        aria-label={`${mark.long}, ${longDay(date.day)}`}
        aria-keyshortcuts={actions.editable ? PIECE_KEYS : undefined}
        style={style}
        onClick={(event) => {
          actions.open(mark, event.currentTarget);
        }}
        className={cn(
          '@container absolute z-1 flex flex-col overflow-hidden rounded-md border py-0.5 text-left text-sm leading-[1.15] ring-1 ring-surface focus-visible:z-10',
          block.end - block.start < 45 && 'justify-center py-0',
          tones.chip,
          tones.border,
          exam ? 'font-bold' : 'font-semibold',
          done && 'border-line bg-muted font-normal text-fg-muted line-through',
          actions.editable && 'pointer-fine:cursor-grab',
          dragging && 'z-20 shadow-raised pointer-fine:cursor-grabbing',
        )}
      >
        <span
          // Parado llega hasta donde otra lo tapa, para que se corte con puntos y no a media palabra
          style={
            { '--seen': `${String((block.seen / 60) * HOUR_REM - EDGE_REM)}rem` } as CSSProperties
          }
          className={cn(
            'flex max-w-full shrink-0 flex-col',
            upright &&
              '@max-[3.25rem]:h-(--seen) @max-[3.25rem]:w-full @max-[3.25rem]:justify-center @max-[3.25rem]:text-xs @max-[3.25rem]:leading-[1.15] @max-[3.25rem]:[writing-mode:vertical-rl]',
          )}
        >
          <span
            className={cn(
              'max-w-full shrink-0 px-1 break-words hyphens-auto',
              CLAMP[Math.min(flows ? 1 : lines - (whole ? 2 : 1), CLAMP.length) - 1],
              upright && UPRIGHT_LINE,
            )}
          >
            <span>
              <KindMark
                kind={date.kind}
                done={done}
                tone={done ? null : tone}
                inline
                // En una columna muy angosta ese lugar es del título. El punto no dice más que el color, así que se va antes
                className={cn(
                  'hidden',
                  date.kind === 'other' ? '@[6.5rem]:inline-block' : 'size-3 @[4rem]:inline-block',
                )}
              />
              {title}
              {flows && span.startsAt !== null ? (
                <>
                  {/* El espacio va afuera. Dentro no dejaría bajar la hora, y partiría la última palabra del título */}{' '}
                  <span className="font-normal whitespace-nowrap tabular-nums">
                    {calendarDatesText.timeRange(span.startsAt, null)}
                  </span>
                </>
              ) : null}
            </span>
          </span>
          {flows || time === null || span.startsAt === null ? null : (
            <span
              className={cn(
                'max-w-full shrink-0 px-1 font-normal tabular-nums',
                whole ? 'line-clamp-2 text-balance break-words' : 'truncate',
                // Con tres a la misma hora ya solo cabe un renglón parado, y es del título. La hora la dice dónde está
                upright && [UPRIGHT_LINE, '@max-[1.75rem]:hidden'],
              )}
            >
              {whole ? time : calendarDatesText.timeRange(span.startsAt, null)}
            </span>
          )}
        </span>
        {actions.editable ? (
          <span
            aria-hidden
            data-resize
            className="absolute inset-x-0 bottom-0 hidden h-2 cursor-ns-resize pointer-fine:block"
          />
        ) : null}
      </button>
    </PieceMenu>
  );
}

/** El día y los minutos de ahora en la hora del alumno, al corriente cada minuto */
function useNow(timeZone: string): { day: string; minutes: number } {
  const [now, setNow] = useState(() => wallClock(new Date(), timeZone));
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(wallClock(new Date(), timeZone));
    }, 60_000);
    return () => {
      clearInterval(timer);
    };
  }, [timeZone]);
  return now;
}
