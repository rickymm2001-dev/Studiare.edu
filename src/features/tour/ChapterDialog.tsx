// La capa de una vista del recorrido por capítulos (lista, paso o cierre). Es un diálogo modal de Radix, como el globo
// de los pasos, así que atrapa el foco y esconde el resto. Escape sale y un clic fuera no hace nada. En el teléfono es
// una hoja abajo, y en la tableta también cuando señala algo, porque ahí no cabe a un lado. En computadora va junto a
// lo que señala, o al centro. Es el mismo diálogo en todas las vistas, así el fondo no parpadea al cambiar de paso. Con
// letra grande o poca altura el texto se desplaza y los botones se quedan al pie, para no bajar a buscarlos en cada paso
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { Backdrop } from './Backdrop';
import { LeaveButton, StepBar, TOUR_BODY, TOUR_FOOTER } from './ChapterChrome';
import { placeBalloon, type Rect } from './placement';
import { useBoxSize, useTargetBox } from './targetBox';

const PADDING = 4;

/** Entre lo resaltado y la hoja, cuando la hoja tapa el final */
const SHEET_GAP = 8;
const MAX_RADIUS = 24;

const radiusOf = (element: Element | null): number => {
  const radius = element ? Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) : 0;
  return Number.isFinite(radius) ? radius : 0;
};

/** Las esquinas del resaltado siguen las de lo que señala, o las de su primera tarjeta si es un grupo sin orilla propia */
function radiusAround(target: HTMLElement | null): number {
  const own = radiusOf(target);
  const first = own > 0 ? 0 : radiusOf(target?.firstElementChild ?? null);
  // Una píldora dentro de un grupo no dice cómo son las esquinas del grupo
  return (own > 0 ? Math.min(own, MAX_RADIUS) : first > MAX_RADIUS ? 0 : first) + PADDING;
}

export function ChapterDialog({
  viewKey,
  eyebrow,
  title,
  largeTitle = false,
  description,
  target,
  phone,
  compact,
  waiting = false,
  step,
  onLeave,
  onArrow,
  footer,
  children,
}: {
  /** Cambia con cada vista, para llevar el foco a su título */
  viewKey: string;
  eyebrow?: string;
  title: string;
  /** El título va más grande que lo de adentro, como en la lista de capítulos */
  largeTitle?: boolean;
  description?: string;
  target: HTMLElement | null;
  phone: boolean;
  /** Menos de 1024 px */
  compact: boolean;
  /** Todavía busca lo que señala. Se ve solo el fondo, para que no salte de sitio */
  waiting?: boolean;
  /** El avance de un paso. Con él el encabezado trae Salir y la barra de tramos */
  step?: { number: number; total: number };
  onLeave: () => void;
  /** Las flechas cambian de paso, solo con el foco en el título, para no estorbar en los campos */
  onArrow?: (direction: 1 | -1) => void;
  /** Los botones. Se quedan a la vista aunque lo de arriba no quepa */
  footer: ReactNode;
  children?: ReactNode;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [balloon, setBalloon] = useState<HTMLDivElement | null>(null);
  const { viewport, box } = useTargetBox(target);
  const { box: ownBox } = useTargetBox(balloon);
  const size = useBoxSize(balloon);
  const around: Rect | null = box && {
    left: box.left - PADDING,
    top: box.top - PADDING,
    width: box.width + PADDING * 2,
    height: box.height + PADDING * 2,
  };
  const mode = phone || (compact && around) ? 'sheet' : around ? 'anchored' : 'center';
  // Algo más alto que el lugar que deja la hoja se resalta hasta donde se ve, sin encender la barra de abajo
  const room = mode === 'sheet' && around && ownBox ? ownBox.top - SHEET_GAP - around.top : 0;
  const hole = around && room > 0 ? { ...around, height: Math.min(around.height, room) } : around;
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
          <Backdrop hole={hole} radius={radiusAround(target)} />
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
            'fixed z-50 flex flex-col overflow-hidden border border-line bg-surface text-fg shadow-raised outline-none',
            waiting && 'opacity-0',
            mode === 'sheet' &&
              'inset-x-3 bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+0.75rem)] max-h-[calc(100dvh-var(--spacing-nav)-env(safe-area-inset-bottom)-1.5rem)] rounded-xl',
            mode === 'anchored' &&
              'w-[min(24rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-1.5rem)] rounded-xl',
            mode === 'center' &&
              'top-1/2 left-1/2 w-[min(28rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl',
          )}
        >
          <div className={TOUR_BODY}>
            <div className="flex items-start gap-2">
              <Dialog.Title
                ref={titleRef}
                tabIndex={-1}
                className="flex min-w-0 flex-1 flex-col gap-0.5 outline-none"
              >
                {eyebrow ? (
                  <>
                    <span className="eyebrow">{eyebrow}</span>{' '}
                  </>
                ) : null}
                <span className={cn('font-bold', largeTitle ? 'text-2xl text-heading' : 'text-lg')}>
                  {title}
                </span>
              </Dialog.Title>
              {step ? <LeaveButton onLeave={onLeave} /> : null}
            </div>
            {step ? <StepBar {...step} /> : null}
            {description ? (
              <Dialog.Description className="text-base text-fg">{description}</Dialog.Description>
            ) : null}
            {children}
          </div>
          <div className={TOUR_FOOTER}>{footer}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
