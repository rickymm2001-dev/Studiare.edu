// La capa de una vista del recorrido por capítulos (lista, paso o cierre). Es un diálogo modal de Radix, como el globo
// de los pasos, así que atrapa el foco y esconde el resto. Escape sale y un clic fuera no hace nada. En el teléfono es
// una hoja abajo. En computadora va junto a lo que señala, o al centro
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { Backdrop } from './Backdrop';
import { placeBalloon, type Rect } from './placement';
import { useBoxSize, useTargetBox } from './targetBox';

const PADDING = 4;

export function ChapterDialog({
  viewKey,
  eyebrow,
  title,
  description,
  target,
  phone,
  onLeave,
  onArrow,
  children,
}: {
  /** Cambia con cada vista, para llevar el foco a su título */
  viewKey: string;
  eyebrow?: string;
  title: string;
  description?: string;
  target: HTMLElement | null;
  phone: boolean;
  onLeave: () => void;
  /** Las flechas cambian de paso, solo con el foco en el título, para no estorbar en los campos */
  onArrow?: (direction: 1 | -1) => void;
  children: ReactNode;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [balloon, setBalloon] = useState<HTMLDivElement | null>(null);
  const { viewport, box } = useTargetBox(target);
  const size = useBoxSize(balloon);
  const hole: Rect | null = box && {
    left: box.left - PADDING,
    top: box.top - PADDING,
    width: box.width + PADDING * 2,
    height: box.height + PADDING * 2,
  };
  const mode = phone ? 'sheet' : hole ? 'anchored' : 'center';
  const placement =
    mode === 'anchored' && hole && size
      ? placeBalloon({ target: hole, size, viewport, prefer: 'right', align: 'start' })
      : null;

  useEffect(() => {
    titleRef.current?.focus();
  }, [viewKey]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== titleRef.current) return;
    if (event.key === 'ArrowRight') onArrow?.(1);
    else if (event.key === 'ArrowLeft') onArrow?.(-1);
  };

  return (
    <Dialog.Root open modal>
      <Dialog.Portal>
        <Dialog.Overlay aria-hidden data-tour-backdrop className="animate-veil fixed inset-0 z-40">
          <Backdrop hole={hole} />
        </Dialog.Overlay>
        <Dialog.Content
          ref={setBalloon}
          aria-modal="true"
          data-tour-mode={mode}
          {...(description ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            titleRef.current?.focus();
          }}
          // Quien cierra el recorrido decide a dónde va el foco
          onCloseAutoFocus={(event) => {
            event.preventDefault();
          }}
          onEscapeKeyDown={(event) => {
            event.preventDefault();
            onLeave();
          }}
          onInteractOutside={(event) => {
            event.preventDefault();
          }}
          onKeyDown={onKeyDown}
          style={
            mode === 'anchored'
              ? placement
                ? { left: placement.left, top: placement.top }
                : { left: 0, top: 0, opacity: 0 }
              : undefined
          }
          className={cn(
            'fixed z-50 flex flex-col gap-3 overflow-y-auto border border-line bg-surface p-4 text-fg shadow-raised outline-none sm:p-5',
            mode === 'sheet' &&
              'inset-x-3 bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+0.75rem)] max-h-[calc(100dvh-var(--spacing-nav)-env(safe-area-inset-bottom)-1.5rem)] rounded-xl',
            mode === 'anchored' &&
              'w-[min(24rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-1.5rem)] rounded-xl',
            mode === 'center' &&
              'top-1/2 left-1/2 w-[min(28rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl',
          )}
        >
          <Dialog.Title ref={titleRef} tabIndex={-1} className="flex flex-col gap-0.5 outline-none">
            {eyebrow ? (
              <>
                <span className="eyebrow">{eyebrow}</span>{' '}
              </>
            ) : null}
            <span className="text-lg font-bold">{title}</span>
          </Dialog.Title>
          {description ? (
            <Dialog.Description className="text-base text-fg">{description}</Dialog.Description>
          ) : null}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
