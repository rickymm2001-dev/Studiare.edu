// Donde se abren el alta rápida y el detalle de una fecha. Con lugar es una burbuja junto a lo que se tocó, y sigue a la fecha
// si cambia de día. En el teléfono es un diálogo. Al cerrarse el foco regresa a donde estaba y, si eso ya no existe, al
// título del calendario, para que quien usa teclado no pierda su lugar
import { Popover } from 'radix-ui';
import { useMemo, useRef, type ReactNode } from 'react';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { Dialog } from '@/ui/components/dialog';
import { seenRect, usePanelFocus, type PanelAnchor } from './panelAnchor';

export function FloatingPanel({
  open,
  onClose,
  label,
  wide,
  anchor,
  follow,
  place,
  children,
}: {
  open: boolean;
  /** byPress dice que se cerró por tocar fuera, y entonces el clic de ese toque todavía viene */
  onClose: (byPress: boolean) => void;
  label: string;
  /** Hay lugar para la burbuja */
  wide: boolean;
  anchor: PanelAnchor;
  /** Lo que la burbuja sigue si está a la vista. Sin él, o si no se ve, va junto a lo que se tocó */
  follow?: string;
  /** Cambia cuando lo que se sigue cambió de lugar */
  place?: unknown;
  children: ReactNode;
}) {
  const focus = usePanelFocus();
  const pressed = useRef(false);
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
        open={open}
        onClose={() => {
          onClose(false);
        }}
        title={label}
        closeLabel={calendarDatesText.detail.close}
        onCloseAutoFocus={focus.onCloseAutoFocus}
      >
        {children}
      </Dialog>
    );
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        onClose(pressed.current);
        pressed.current = false;
      }}
    >
      <Popover.Anchor virtualRef={virtualRef} />
      <Popover.Portal>
        <Popover.Content
          aria-label={label}
          side="right"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          onPointerDownOutside={() => {
            pressed.current = true;
          }}
          onOpenAutoFocus={focus.onOpenAutoFocus}
          onCloseAutoFocus={focus.onCloseAutoFocus}
          className="animate-menu z-50 max-h-(--radix-popover-content-available-height) w-94 overflow-y-auto rounded-lg border border-line bg-surface p-4 text-fg shadow-raised outline-none"
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
