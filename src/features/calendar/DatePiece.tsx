// Una fecha que se puede tocar y arrastrar, en el mes y en el renglón de todo el día de la semana. Y la pieza punteada que
// aparece en su lugar mientras se escribe una nueva. El título usa varios renglones, porque en una columna angosta uno solo no
// alcanza para saber qué es, y la hora en que empieza se lee siempre
import type { CalendarDateKind } from '@/data/schemas/studentDates';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { cn } from '@/ui/cn';
import { SUBJECT_TONE_CLASSES, type SubjectTone } from '@/ui/tones';
import type { DateMark } from './dateMarks';
import { longDay } from './dayFormat';
import { KindMark } from './KindMark';
import type { DraftPiece, PieceActions, PieceLines } from './pieces';
import { PieceMenu } from './PieceMenu';
import { PIECE_KEYS } from './usePieceKeys';

// El título y la hora van juntos si caben en un renglón. Si no, la hora baja
const shape =
  'flex w-full min-w-0 flex-wrap content-center items-start gap-x-1 rounded-sm border px-1 py-0.5 text-left text-sm leading-tight font-medium select-none pointer-coarse:min-h-touch';

const CLAMP: Record<PieceLines, string> = { 2: 'line-clamp-2', 3: 'line-clamp-3' };

function PieceText({
  title,
  startsAt,
  kind,
  done,
  tone,
  lines,
}: {
  title: string;
  startsAt: string | null;
  kind: CalendarDateKind;
  done: boolean;
  tone: SubjectTone;
  lines: PieceLines;
}) {
  return (
    <>
      <span className={cn('max-w-full min-w-0 break-words hyphens-auto', CLAMP[lines])}>
        {/* En un solo hijo, para que la seña vaya en el primer renglón del título en todos los navegadores */}
        <span>
          <KindMark kind={kind} done={done} tone={done ? null : tone} inline className="size-3" />
          {title}
        </span>
      </span>
      {startsAt === null ? null : (
        <span className="font-normal whitespace-nowrap tabular-nums">
          {calendarDatesText.timeRange(startsAt, null)}
        </span>
      )}
    </>
  );
}

export function DatePiece({
  mark,
  actions,
  lines,
  dragging = false,
}: {
  mark: DateMark;
  actions: PieceActions;
  /** Cuántos renglones puede usar el título */
  lines: PieceLines;
  /** Se está arrastrando */
  dragging?: boolean;
}) {
  const { done = false, exam, date, title, tone } = mark;
  const tones = SUBJECT_TONE_CLASSES[tone];
  return (
    <PieceMenu mark={mark} actions={actions}>
      <button
        type="button"
        data-piece={mark.id}
        aria-haspopup="dialog"
        aria-label={`${mark.long}, ${longDay(date.day)}`}
        aria-keyshortcuts={actions.editable ? PIECE_KEYS : undefined}
        onClick={(event) => {
          actions.open(mark, event.currentTarget);
        }}
        className={cn(
          shape,
          'press hover:border-current',
          tones.chip,
          tones.border,
          exam && 'font-bold',
          done && 'border-line bg-muted font-normal text-fg-muted line-through',
          actions.editable && 'pointer-fine:cursor-grab',
          dragging && 'opacity-60 pointer-fine:cursor-grabbing',
        )}
      >
        <PieceText
          title={title}
          startsAt={date.startsAt}
          kind={date.kind}
          done={done}
          tone={tone}
          lines={lines}
        />
      </button>
    </PieceMenu>
  );
}

/** La que se está escribiendo. El formulario ya dice todo, así que aquí solo se ve */
export function DraftChip({ draft, lines }: { draft: DraftPiece; lines: PieceLines }) {
  return (
    <span
      data-draft
      aria-hidden
      className={cn(
        shape,
        'border-dashed bg-surface text-fg',
        SUBJECT_TONE_CLASSES[draft.tone].border,
      )}
    >
      <PieceText
        title={draft.title}
        startsAt={draft.startsAt}
        kind={draft.kind}
        done={false}
        tone={draft.tone}
        lines={lines}
      />
    </span>
  );
}
