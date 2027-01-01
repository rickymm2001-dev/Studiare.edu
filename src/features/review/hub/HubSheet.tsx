// Donde se abre un mazo o una tarjeta sin perder la lista. En computadora va debajo de lo de hoy, a la izquierda, y en
// el teléfono sube desde abajo como hoja. Al abrirse en computadora se acerca si quedó fuera de la vista, sin animación
import { Dialog } from 'radix-ui';
import { useEffect, useRef, type ReactNode } from 'react';
import { useReturnFocus } from '@/ui/hooks/use-return-focus';

export function HubSheet({
  desktop,
  label,
  focusOnOpen = false,
  returnTo,
  onClose,
  children,
}: {
  desktop: boolean;
  label: string;
  /** En computadora, pasar el foco a la hoja al abrirla. En el teléfono siempre pasa */
  focusOnOpen?: boolean;
  /** En el teléfono, a dónde va el foco al cerrarla si lo que la abrió ya no está, como el cajón de crear un mazo */
  returnTo?: () => HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const returnFocus = useReturnFocus();
  const panelRef = useRef<HTMLElement>(null);
  const takeFocus = useRef(focusOnOpen);
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (takeFocus.current) panel.focus({ preventScroll: true });
    // jsdom no lo trae
    if (typeof panel.scrollIntoView === 'function') panel.scrollIntoView({ block: 'nearest' });
  }, []);
  if (desktop) {
    return (
      <section
        ref={panelRef}
        tabIndex={-1}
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
            if (document.activeElement === document.body) returnTo?.()?.focus();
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
