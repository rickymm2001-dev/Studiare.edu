// Una fecha que se puede tocar y arrastrar, en el mes y en el renglón de todo el día de la semana. Y la pieza punteada que
// aparece en su lugar mientras se escribe una nueva
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { cn } from '@/ui/cn';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import type { DateMark } from './dateMarks';
import { longDay } from './dayFormat';
import { KindMark } from './KindMark';
import type { DraftPiece, PieceActions } from './pieces';
import { PieceMenu } from './PieceMenu';
import { PIECE_KEYS } from './usePieceKeys';

const shape =
  'flex w-full min-w-0 items-center gap-1 rounded-sm border px-1.5 py-0.5 text-left text-sm font-medium select-none';

export function DatePiece({
  mark,
  actions,
  dragging = false,
}: {
  mark: DateMark;
  actions: PieceActions;
  /** Se está arrastrando */
  dragging?: boolean;
}) {
  const { done = false, exam, date, time, title, tone } = mark;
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
          'press',
          tones.chip,
          exam ? cn(tones.border, 'font-bold') : 'border-transparent hover:border-current',
          done && 'bg-muted font-normal text-fg-muted line-through',
          actions.editable && 'pointer-fine:cursor-grab',
          dragging && 'opacity-60 pointer-fine:cursor-grabbing',
        )}
      >
        <KindMark kind={date.kind} done={done} className="size-3" />
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {time === null ? null : (
          <span className="hidden shrink-0 font-normal tabular-nums @[56rem]:inline">{time}</span>
        )}
      </button>
    </PieceMenu>
  );
}

/** La que se está escribiendo. El formulario ya dice todo, así que aquí solo se ve */
export function DraftChip({ draft }: { draft: DraftPiece }) {
  const tones = SUBJECT_TONE_CLASSES[draft.tone];
  return (
    <span
      data-draft
      aria-hidden
      className={cn(shape, 'border-dashed bg-surface text-fg', tones.border)}
    >
      <KindMark kind={draft.kind} done={false} className="size-3" />
      <span className="min-w-0 flex-1 truncate">{draft.title}</span>
      {draft.startsAt === null ? null : (
        <span className="hidden shrink-0 font-normal tabular-nums @[56rem]:inline">
          {calendarDatesText.timeRange(draft.startsAt, draft.endsAt)}
        </span>
      )}
    </span>
  );
}
