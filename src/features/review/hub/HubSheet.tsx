// Donde se abre un mazo o una tarjeta sin perder la lista. En computadora va debajo de lo de hoy, a la izquierda, y en
// el teléfono sube desde abajo como hoja
import { Dialog } from 'radix-ui';
import type { ReactNode } from 'react';
import { useReturnFocus } from '@/ui/hooks/use-return-focus';

export function HubSheet({
  desktop,
  label,
  onClose,
  children,
}: {
  desktop: boolean;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const returnFocus = useReturnFocus();
  if (desktop) {
    return (
      <section
        aria-label={label}
        className="animate-rise rounded-lg border border-line bg-surface p-5"
      >
        {children}
      </section>
    );
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="animate-veil fixed inset-0 z-40 bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={returnFocus.onOpenAutoFocus}
          onCloseAutoFocus={(event) => {
            returnFocus.onCloseAutoFocus(event);
          }}
          className="animate-rise fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col overflow-y-auto overscroll-contain rounded-t-xl border-t border-line bg-surface px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-raised outline-none"
        >
          <Dialog.Title className="sr-only">{label}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
