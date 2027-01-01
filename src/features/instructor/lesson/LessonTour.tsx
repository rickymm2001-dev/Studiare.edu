// El recorrido corto de la pantalla de una clase. Una burbuja pasa por cinco partes, las resalta y dice para qué sirve cada una. Solo
// empieza si alguien lo pide, no tapa la pantalla y se cierra con Saltar, con Escape o tocando afuera
import { Popover } from 'radix-ui';
import { useEffect, useMemo, useState, type RefObject } from 'react';
import { Button } from '@/ui/components/button';
import { text } from '../instructorState';

const copy = text.lessonTour;

export interface TourStep {
  /** El selector de lo que se resalta */
  target: string;
  text: string;
  side: 'right' | 'bottom' | 'left';
}

/** Junto a qué va la burbuja. Una parte muy alta la dejaría fuera de la pantalla, así que va junto a su título. Si la parte no está, al nombre de la clase */
function anchorOf(selector: string): HTMLElement {
  const part = document.querySelector<HTMLElement>(selector);
  return (
    (part && isTall(part)
      ? (part.querySelector<HTMLElement>('h2') ?? (part.firstElementChild as HTMLElement | null))
      : null) ??
    part ??
    document.querySelector<HTMLElement>('h1') ??
    document.body
  );
}
const isTall = (part: HTMLElement) => part.offsetHeight > window.innerHeight * 0.6;

export function LessonTour({
  steps,
  onClose,
  returnRef,
}: {
  steps: readonly TourStep[];
  onClose: () => void;
  /** El botón que lo empezó, a donde vuelve el foco */
  returnRef: RefObject<HTMLButtonElement | null>;
}) {
  const [at, setAt] = useState(0);
  const step = steps[Math.min(at, steps.length - 1)];
  const last = at >= steps.length - 1;
  const selector = step?.target ?? '';
  const anchor = useMemo(
    () => ({
      current: {
        getBoundingClientRect: () => anchorOf(selector).getBoundingClientRect(),
        // Con esto la burbuja lo sigue al desplazar la página
        get contextElement() {
          return anchorOf(selector);
        },
      },
    }),
    [selector],
  );

  useEffect(() => {
    const part = selector === '' ? null : document.querySelector<HTMLElement>(selector);
    if (!part) return;
    if ('scrollIntoView' in part)
      part.scrollIntoView({ block: isTall(part) ? 'start' : 'nearest' });
    const { outline, outlineOffset } = part.style;
    part.style.outline = '3px solid var(--color-indicator)';
    part.style.outlineOffset = '2px';
    return () => {
      part.style.outline = outline;
      part.style.outlineOffset = outlineOffset;
    };
  }, [selector]);

  if (!step) return null;
  return (
    <Popover.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Popover.Anchor virtualRef={anchor} />
      <Popover.Portal>
        <Popover.Content
          aria-label={copy.label}
          side={step.side}
          align="start"
          sideOffset={12}
          collisionPadding={12}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnRef.current?.focus({ preventScroll: true });
          }}
          className="animate-menu z-50 flex w-[min(20rem,calc(100vw-1.5rem))] flex-col gap-3 rounded-lg border border-line bg-surface p-4 text-fg shadow-raised outline-none"
        >
          <div aria-live="polite" className="flex flex-col gap-1">
            <p className="m-0 text-sm text-fg-muted tabular-nums">
              {copy.step(at + 1, steps.length)}
            </p>
            <p className="m-0 text-base leading-snug">{step.text}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {last ? null : (
              <Button
                variant="ghost"
                size="sm"
                className="-ml-3 px-3 pointer-coarse:min-h-touch"
                onClick={onClose}
              >
                {copy.skip}
              </Button>
            )}
            <span className="ml-auto flex gap-2">
              {at > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-3 pointer-coarse:min-h-touch"
                  onClick={() => {
                    setAt(at - 1);
                  }}
                >
                  {copy.previous}
                </Button>
              ) : null}
              <Button
                variant="tint"
                size="sm"
                autoFocus
                className="pointer-coarse:min-h-touch"
                onClick={() => {
                  if (last) onClose();
                  else setAt(at + 1);
                }}
              >
                {last ? copy.done : copy.next}
              </Button>
            </span>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
