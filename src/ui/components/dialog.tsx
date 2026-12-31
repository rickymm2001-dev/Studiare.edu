// Diálogos. Dialog es para una tarea corta que pide atención completa, y ConfirmDialog para confirmar algo que no se puede
// deshacer. Los dos son de Radix, así que atrapan el foco, se cierran con Escape y al cerrarse el foco vuelve a donde
// estaba. ConfirmDialog no se cierra tocando fuera y empieza con el foco en Cancelar. Pesan, así que se importan desde
// pantallas que cargan por demanda, nunca desde el marco de la app
import { X } from 'lucide-react';
import { AlertDialog, Dialog as RadixDialog } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { useReturnFocus } from '@/ui/hooks/use-return-focus';
import { Button } from './button';

const veil = 'animate-veil fixed inset-0 z-40 bg-black/50';
// Va centrado con márgenes y no con translate, para que la entrada pueda usar transform
const box =
  'animate-dialog fixed inset-0 z-50 m-auto flex h-fit max-h-[calc(100dvh-3rem)] w-[calc(100%-2rem)] flex-col rounded-xl border border-line bg-surface shadow-raised outline-none';

const SIZES = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' } as const;

export function Dialog({
  open,
  onClose,
  title,
  description,
  closeLabel,
  size = 'sm',
  footer,
  onCloseAutoFocus,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** Lo que lee el lector de pantalla en el botón de cerrar */
  closeLabel: string;
  size?: keyof typeof SIZES;
  /** Los botones. Quedan fijos abajo aunque el contenido se recorra */
  footer?: ReactNode;
  /** Para mandar el foco a otra parte al cerrar */
  onCloseAutoFocus?: (event: Event) => void;
  children: ReactNode;
}) {
  const returnFocus = useReturnFocus();
  return (
    <RadixDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={veil} />
        <RadixDialog.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={returnFocus.onOpenAutoFocus}
          onCloseAutoFocus={(event) => {
            if (onCloseAutoFocus) onCloseAutoFocus(event);
            else returnFocus.onCloseAutoFocus(event);
          }}
          className={cn(box, SIZES[size])}
        >
          <div className="flex items-start gap-3 px-5 pt-5 pb-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <RadixDialog.Title className="m-0 text-xl font-extrabold tracking-tight text-heading">
                {title}
              </RadixDialog.Title>
              {description ? (
                <RadixDialog.Description className="m-0 text-base text-fg-muted">
                  {description}
                </RadixDialog.Description>
              ) : null}
            </div>
            <RadixDialog.Close
              aria-label={closeLabel}
              className="press -mt-2.5 -mr-2.5 grid size-touch shrink-0 place-items-center rounded-full text-fg-muted hover:bg-muted hover:text-fg"
            >
              <X aria-hidden className="size-5" />
            </RadixDialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-5">{children}</div>
          {footer ? <Footer>{footer}</Footer> : null}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  /** Qué pasa si acepta, y si se puede deshacer */
  body: string;
  /** Un verbo, como Eliminar mazo. Nunca Aceptar a secas */
  confirmLabel: string;
  cancelLabel: string;
  /** El botón va en rojo cuando algo se borra o se cierra */
  danger?: boolean;
  /** Mientras se guarda nada se puede tocar ni cerrar */
  busy?: boolean;
  /** No cierra el diálogo. Quien lo usa lo cierra cuando terminó bien */
  onConfirm: () => void;
  onCancel: () => void;
  /** Algo más que se necesita para confirmar, como un motivo o el error de la última vez */
  children?: ReactNode;
}) {
  const returnFocus = useReturnFocus();
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onCancel();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={veil} />
        <AlertDialog.Content
          onOpenAutoFocus={returnFocus.onOpenAutoFocus}
          onCloseAutoFocus={(event) => {
            returnFocus.onCloseAutoFocus(event);
          }}
          className={cn(box, SIZES.sm)}
        >
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-5">
            <AlertDialog.Title className="m-0 text-xl font-extrabold tracking-tight text-heading">
              {title}
            </AlertDialog.Title>
            <AlertDialog.Description className="m-0 text-base leading-relaxed text-fg">
              {body}
            </AlertDialog.Description>
            {children}
          </div>
          <Footer>
            <AlertDialog.Cancel asChild>
              <Button variant="ghost" disabled={busy}>
                {cancelLabel}
              </Button>
            </AlertDialog.Cancel>
            <Button
              variant={danger ? 'danger' : 'primary'}
              disabled={busy}
              aria-busy={busy}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </Footer>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

function Footer({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-4">
      {children}
    </div>
  );
}
