// Cajón que entra desde un lado de la pantalla, como el menú de los paneles en el teléfono. Es un diálogo de
// Radix, así que atrapa el foco, se cierra con Escape o tocando fuera, y al cerrarse el foco vuelve a donde estaba. En el
// teléfono ocupa todo el ancho. El pie se queda fijo abajo, para que el botón de guardar siempre se vea
import { X, type LucideIcon } from 'lucide-react';
import { Dialog } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '../cn';
import { useReturnFocus } from '../hooks/use-return-focus';

export function SideDrawer({
  open,
  onClose,
  title,
  hint,
  icon: Icon,
  mark,
  closeLabel,
  footer,
  side = 'right',
  size = 'normal',
  tone = 'surface',
  onCloseAutoFocus,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Una línea bajo el título */
  hint?: string | null;
  icon: LucideIcon;
  /** En lugar del ícono, como las iniciales de una persona */
  mark?: ReactNode;
  closeLabel: string;
  footer?: ReactNode;
  /** De qué lado entra */
  side?: 'left' | 'right';
  /** El ancho del que entra por la derecha. wide es para una lista con varias columnas */
  size?: 'normal' | 'wide';
  /** El fondo del contenido, de orilla a orilla. menu es el azul del menú de los paneles */
  tone?: 'surface' | 'menu';
  /** Para mandar el foco a otra parte al cerrar. giveBack lo regresa a donde estaba, como siempre */
  onCloseAutoFocus?: (event: Event, giveBack: () => void) => void;
  children: ReactNode;
}) {
  const returnFocus = useReturnFocus();
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="animate-veil fixed inset-0 z-40 bg-black/50" />
        <Dialog.Content
          {...(hint ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={returnFocus.onOpenAutoFocus}
          onCloseAutoFocus={(event) => {
            const giveBack = () => {
              returnFocus.onCloseAutoFocus(event);
            };
            if (onCloseAutoFocus) onCloseAutoFocus(event, giveBack);
            else giveBack();
          }}
          className={cn(
            'fixed inset-y-0 z-50 flex flex-col border-line bg-surface shadow-raised outline-none',
            side === 'right'
              ? cn(
                  'animate-drawer right-0 w-full border-l sm:rounded-l-[1.3rem]',
                  size === 'wide' ? 'max-w-3xl' : 'max-w-xl',
                )
              : 'animate-drawer-left left-0 w-[calc(100%-3rem)] max-w-xs rounded-r-[1.3rem] border-r',
          )}
        >
          <div className="flex items-center gap-4 border-b border-line px-5 py-4">
            {mark ?? (
              <span
                aria-hidden
                className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-heading"
              >
                <Icon strokeWidth={2} className="size-5" />
              </span>
            )}
            <div className="flex min-w-0 flex-1 flex-col">
              <Dialog.Title className="m-0 text-xl font-extrabold tracking-tight text-heading">
                {title}
              </Dialog.Title>
              {hint ? (
                <Dialog.Description className="text-sm wrap-anywhere text-fg-muted">
                  {hint}
                </Dialog.Description>
              ) : null}
            </div>
            <Dialog.Close
              aria-label={closeLabel}
              className="grid size-touch shrink-0 place-items-center rounded-full text-fg-muted hover:bg-muted hover:text-fg"
            >
              <X aria-hidden className="size-5" />
            </Dialog.Close>
          </div>
          <div
            className={cn(
              'flex-1 overflow-y-auto py-5 text-base',
              tone === 'menu' ? 'rounded-br-[1.3rem] bg-menu px-3 text-menu-fg' : 'px-5',
            )}
          >
            {children}
          </div>
          {footer ? (
            <div className="border-t border-line px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
              {footer}
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
