// Una fecha en un renglón, para la agenda y Mi día. En el calendario nuevo se abre al tocarla, se borra con Supr y un pendiente
// se palomea ahí mismo. Con la base de antes es solo texto
import { Check } from 'lucide-react';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { cn } from '@/ui/cn';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import type { DateMark } from './dateMarks';
import { KindMark } from './KindMark';
import type { PieceActions } from './pieces';
import { PieceMenu } from './PieceMenu';
import { removeFromRow, ROW_KEYS } from './rowKeys';

export function MarkLine({ mark, actions }: { mark: DateMark; actions: PieceActions | null }) {
  const { date, title, time, note, done = false, tone } = mark;
  const tones = SUBJECT_TONE_CLASSES[tone];
  const name = (
    <>
      <span
        className={cn(
          'text-base font-semibold break-words',
          done && 'font-medium text-fg-muted line-through',
        )}
      >
        {title}
      </span>
      {time === null ? null : <span className="text-sm text-fg-muted tabular-nums">{time}</span>}
      {note === null ? null : <span className="text-sm break-words text-fg-muted">{note}</span>}
    </>
  );
  return (
    <li className="flex items-start gap-2.5">
      {actions?.editable && date.kind === 'pending' ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={calendarDatesText.detail.markDoneFor(title)}
          onClick={() => {
            actions.toggleDone(mark);
          }}
          // El círculo mide 20 px y se toca en 44
          className={cn(
            'press relative mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 before:absolute before:-inset-3 before:content-[""]',
            tones.border,
            done ? cn(tones.solid, 'text-surface') : 'text-transparent hover:bg-muted',
          )}
        >
          <Check aria-hidden strokeWidth={3.5} className="size-3" />
        </button>
      ) : (
        <span
          aria-hidden
          className={cn('grid size-6 shrink-0 place-items-center rounded-full', tones.tile)}
        >
          <KindMark kind={date.kind} done={done} />
        </span>
      )}
      {actions ? (
        <PieceMenu mark={mark} actions={actions}>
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
            className="-my-1 flex min-h-8 min-w-0 flex-1 flex-col rounded-md px-1.5 py-1 text-left -outline-offset-2 hover:bg-muted pointer-coarse:min-h-touch pointer-coarse:justify-center"
          >
            {name}
          </button>
        </PieceMenu>
      ) : (
        <span className="flex min-w-0 flex-col">{name}</span>
      )}
    </li>
  );
}
