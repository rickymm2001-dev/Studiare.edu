// El menú de una fecha, con clic derecho, con la tecla de menú o dejando el dedo sobre ella. Cambia el color, la edita, la
// palomea y la borra. Todo eso también está en su detalle, así que nadie necesita encontrar este menú
import { Check, Pencil, Trash2 } from 'lucide-react';
import { ContextMenu } from 'radix-ui';
import { useRef, type ReactElement, type ReactNode } from 'react';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { cn } from '@/ui/cn';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import { COLOR_OPTIONS, dateTone, type DateMark } from './dateMarks';
import { rescueFocus, toastRoom } from './panelAnchor';
import type { PieceActions } from './pieces';

const text = calendarDatesText.detail;
const AUTO = 'materia';
// Las mismas formas del menú de la app
const item =
  'flex min-h-touch cursor-pointer items-center gap-2.5 rounded-sm px-3 text-base font-medium -outline-offset-2 select-none sm:min-h-9 pointer-coarse:min-h-touch [&_svg]:size-4 [&_svg]:shrink-0';

export function PieceMenu({
  mark,
  actions,
  children,
}: {
  mark: DateMark;
  actions: PieceActions;
  /** El botón de la fecha */
  children: ReactElement;
}) {
  const { date } = mark;
  const colors = [
    {
      value: AUTO,
      label:
        date.subjectTitle === null ? calendarDatesText.colorAutoNone : calendarDatesText.colorAuto,
      swatch:
        SUBJECT_TONE_CLASSES[dateTone({ color: null, subjectTitle: date.subjectTitle })].solid,
    },
    ...COLOR_OPTIONS.map(({ color, label, swatch }) => ({ value: color, label, swatch })),
  ];
  const chosen = date.color ?? AUTO;
  // Con asChild es el botón de la fecha
  const trigger = useRef<HTMLSpanElement>(null);
  // Cuando el menú sale por dejar el dedo, hay teléfonos que al levantarlo todavía mandan el clic. Ese clic abría el detalle
  // encima y cerraba el menú antes de poder usarlo
  const finger = useRef<'no' | 'down' | 'opened'>('no');
  return (
    <ContextMenu.Root
      modal={false}
      onOpenChange={(open) => {
        if (open && finger.current === 'down') finger.current = 'opened';
      }}
    >
      <ContextMenu.Trigger
        ref={trigger}
        asChild
        disabled={!actions.editable}
        onPointerDownCapture={(event) => {
          finger.current = event.pointerType === 'touch' ? 'down' : 'no';
        }}
        onMouseDownCapture={(event) => {
          if (finger.current === 'opened') event.preventDefault();
        }}
        onClickCapture={(event) => {
          // Con el teclado el clic llega con detail en cero, y ese sí es una orden nueva
          if (finger.current === 'opened' && event.detail > 0) {
            event.preventDefault();
            event.stopPropagation();
          }
          finger.current = 'no';
        }}
      >
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          collisionPadding={{ top: 8, left: 8, right: 8, bottom: toastRoom() }}
          aria-label={mark.title}
          // Al borrarla ya no está el botón que abrió el menú
          onCloseAutoFocus={() => {
            setTimeout(rescueFocus, 0);
          }}
          className="animate-menu z-50 min-w-50 rounded-[1rem] border border-line bg-surface p-1.5 text-fg shadow-raised outline-none"
        >
          <ContextMenu.RadioGroup
            value={chosen}
            aria-label={calendarDatesText.form.color}
            onValueChange={(value) => {
              const next = COLOR_OPTIONS.find(({ color }) => color === value)?.color ?? null;
              if (next !== date.color) actions.paint(mark, next);
            }}
            // Con el dedo van en dos renglones, para que los siete quepan en el teléfono más angosto
            className="flex px-1.5 pt-1 pointer-coarse:grid pointer-coarse:w-fit pointer-coarse:grid-cols-4"
          >
            {colors.map(({ value, label, swatch }) => (
              <ContextMenu.RadioItem
                key={value}
                value={value}
                aria-label={label}
                title={label}
                className="group grid size-8 cursor-pointer place-items-center rounded-full outline-none pointer-coarse:size-touch"
              >
                <span
                  className={cn(
                    'grid size-5.5 place-items-center rounded-full text-surface outline-offset-2 group-data-highlighted:outline-2 group-data-highlighted:outline-focus',
                    value === AUTO && 'border-2 border-surface ring-2 ring-line-strong',
                    swatch,
                  )}
                >
                  {value === chosen ? (
                    <Check aria-hidden strokeWidth={3} className="size-3" />
                  ) : null}
                </span>
              </ContextMenu.RadioItem>
            ))}
          </ContextMenu.RadioGroup>
          <ContextMenu.Separator className="mx-1 my-1.5 h-px bg-line" />
          {date.kind === 'pending' ? (
            <Item
              onSelect={() => {
                actions.toggleDone(mark);
              }}
            >
              <Check aria-hidden />
              {mark.done ? text.markOpen : text.markDone}
            </Item>
          ) : null}
          <Item
            onSelect={() => {
              actions.edit(mark, trigger.current);
            }}
          >
            <Pencil aria-hidden />
            {text.edit}
          </Item>
          <Item
            danger
            onSelect={() => {
              actions.remove(mark);
            }}
          >
            <Trash2 aria-hidden />
            {text.remove}
          </Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

function Item({
  danger = false,
  onSelect,
  children,
}: {
  danger?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <ContextMenu.Item
      onSelect={onSelect}
      className={cn(
        item,
        danger
          ? 'text-danger data-highlighted:not-focus-visible:bg-danger-soft'
          : 'data-highlighted:text-heading data-highlighted:not-focus-visible:bg-primary-soft [&_svg]:text-fg-muted',
      )}
    >
      {children}
    </ContextMenu.Item>
  );
}
