// Pinta los avisos breves de toastStore.ts, abajo y sin tapar el dock del teléfono. Es el Toast de Radix, que se lo dice al
// lector de pantalla, detiene la cuenta con el puntero o el foco encima, se cierra con Escape y se alcanza con F8. Se monta
// una sola vez en el marco y con lazy, porque pesa. Va en superficie clara con borde, no en un recuadro oscuro
import { X } from 'lucide-react';
import { Toast as RadixToast } from 'radix-ui';
import { uiText } from '@/i18n/lanes/ui';
import { Button } from './button';
import { dismissToast, TOAST_MS, useToasts } from './toastStore';

export function Toaster() {
  const toasts = useToasts((state) => state.toasts);
  const text = uiText.toast;
  return (
    <RadixToast.Provider label={text.label} swipeDirection="down">
      {toasts.map((toast) => (
        <RadixToast.Root
          key={toast.id}
          open={!toast.closing}
          duration={toast.action ? TOAST_MS.withAction : TOAST_MS.plain}
          onOpenChange={(open) => {
            if (!open) dismissToast(toast.id);
          }}
          className="animate-toast pointer-events-auto flex min-h-touch w-full items-center gap-2 rounded-lg border border-line-strong bg-surface py-1.5 pr-1.5 pl-4 text-fg shadow-raised"
        >
          <RadixToast.Description className="min-w-0 flex-1 py-1 text-base font-medium">
            {toast.text}
          </RadixToast.Description>
          {toast.action ? (
            <RadixToast.Action asChild altText={toast.action.label}>
              <Button variant="tint" size="sm" onClick={toast.action.onSelect}>
                {toast.action.label}
              </Button>
            </RadixToast.Action>
          ) : null}
          <RadixToast.Close
            aria-label={text.close}
            className="press grid size-touch shrink-0 place-items-center rounded-full text-fg-muted hover:bg-muted hover:text-fg sm:size-9"
          >
            <X aria-hidden className="size-4" />
          </RadixToast.Close>
        </RadixToast.Root>
      ))}
      <RadixToast.Viewport
        label={text.region}
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+0.75rem)] z-60 mx-auto flex w-[calc(100%-1.5rem)] max-w-md list-none flex-col gap-2 p-0 outline-none lg:bottom-5"
      />
    </RadixToast.Provider>
  );
}
