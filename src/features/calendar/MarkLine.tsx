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
          // El círculo mide 20 px y se toca en 44. Ocupa lo mismo que la seña de las demás, para que los títulos empiecen parejos
          className="group press relative grid size-6 shrink-0 place-items-center rounded-full before:absolute before:-inset-2.5 before:content-['']"
        >
          <span
            className={cn(
              'grid size-5 place-items-center rounded-full border-2',
              tones.border,
              done ? cn(tones.solid, 'text-surface') : 'text-transparent group-hover:bg-muted',
            )}
          >
            <Check aria-hidden strokeWidth={3.5} className="size-3" />
          </span>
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
            // El primer renglón queda a la altura de la seña. Con el dedo crece hacia arriba y hacia abajo hasta 44 px
            className="-mt-0.5 -mb-1 flex min-w-0 flex-1 flex-col rounded-md px-1.5 py-1 text-left -outline-offset-2 hover:bg-muted pointer-coarse:-mt-2.5 pointer-coarse:-mb-3 pointer-coarse:py-3"
          >
            {name}
          </button>
        </PieceMenu>
      ) : (
        <span className="flex min-w-0 flex-col pt-0.5">{name}</span>
      )}
    </li>
  );
}
