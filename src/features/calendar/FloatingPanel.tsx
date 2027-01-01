// Donde se abren el alta rápida y el detalle de una fecha. Con lugar es una burbuja junto a lo que se tocó, y sigue a la fecha
// si cambia de día. En el teléfono es un diálogo. Los dos se cierran con su botón de arriba, y los botones del pie se quedan
// fijos aunque lo demás se recorra. A dónde regresa el foco lo decide quien lo abre
import { X } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useEffect, useEffectEvent, useMemo, useRef, type ReactNode } from 'react';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { Dialog } from '@/ui/components/dialog';
import { seenRect, toastRoom, type PanelAnchor } from './panelAnchor';

export interface FloatingPanelProps {
  /** byPress dice que se cerró por tocar fuera, y entonces el clic de ese toque todavía viene */
  onClose: (byPress: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  /** Hay lugar para la burbuja */
  wide: boolean;
  anchor: PanelAnchor;
  /** Lo que la burbuja sigue si está a la vista. Sin él, o si no se ve, va junto a lo que se tocó */
  follow?: string;
  /** Cambia cuando lo que se sigue cambió de lugar */
  place?: unknown;
}

export function FloatingPanel({
  onClose,
  onCloseAutoFocus,
  label,
  wide,
  anchor,
  follow,
  place,
  footer,
  children,
}: FloatingPanelProps & {
  label: string;
  /** Los botones de abajo */
  footer?: ReactNode;
  /** Recibe el botón de cerrar de la burbuja, para ponerlo en su primer renglón. En el diálogo es null, porque ya trae el suyo */
  children: (close: ReactNode) => ReactNode;
}) {
  const pressed = useRef(false);
  const bubble = useRef<HTMLDivElement>(null);
  const escape = useEffectEvent(() => {
    onClose(false);
  });
  // Con el foco adentro, Escape cierra la burbuja. Radix se lo daba al aviso de abajo por ser lo último que salió, y se perdía
  // el Deshacer
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !bubble.current?.contains(document.activeElement)) return;
      event.preventDefault();
      event.stopPropagation();
      escape();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, []);
  // Radix vuelve a medir cuando recibe otro objeto
  const virtualRef = useMemo(
    () => ({
      current: {
        place,
        getBoundingClientRect: () =>
          (follow === undefined ? null : seenRect(document.querySelector(follow))) ??
          seenRect(anchor.element) ??
          anchor.rect,
      },
    }),
    [anchor, follow, place],
  );
  if (!wide) {
    return (
      <Dialog
        open
        onClose={() => {
          onClose(false);
        }}
        title={label}
        closeLabel={calendarDatesText.detail.close}
        footer={footer}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {children(null)}
      </Dialog>
    );
  }
  return (
    <Popover.Root
      open
      onOpenChange={(next) => {
        if (next) return;
        onClose(pressed.current);
        pressed.current = false;
      }}
    >
      <Popover.Anchor virtualRef={virtualRef} />
      <Popover.Portal>
        <Popover.Content
          ref={bubble}
          aria-label={label}
          side="right"
          align="start"
          sideOffset={8}
          collisionPadding={{ top: 12, left: 12, right: 12, bottom: toastRoom() }}
          onPointerDownOutside={() => {
            pressed.current = true;
          }}
          onCloseAutoFocus={onCloseAutoFocus}
          className="animate-menu z-50 flex max-h-(--radix-popover-content-available-height) w-94 flex-col rounded-lg border border-line bg-surface text-fg shadow-raised outline-none"
        >
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {children(
              <Popover.Close
                aria-label={calendarDatesText.detail.close}
                className="press -my-2 -mr-2 grid size-touch shrink-0 place-items-center rounded-full text-fg-muted hover:bg-muted hover:text-fg"
              >
                <X aria-hidden className="size-5" />
              </Popover.Close>,
            )}
          </div>
          {footer ? (
            <div className="flex items-center gap-2 border-t border-line px-4 py-2.5">{footer}</div>
          ) : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
