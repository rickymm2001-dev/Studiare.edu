// El aviso de cambios sin guardar, sin saber quién lo pide. Lo usa UnsavedChangesGuard cuando el router detiene un
// cambio de pantalla, y los editores que se cierran sin cambiar de dirección, como el de tarjetas de un mazo y el
// panel de Buscar tarjetas. Seguir editando es lo seguro, así que recibe el foco al abrir y es lo que hace Escape
import { AlertDialog } from 'radix-ui';
import { useRef } from 'react';
import { Button } from '@/ui/components/button';
import { useReturnFocus } from '@/ui/hooks/use-return-focus';

/** Los textos del aviso */
export interface UnsavedChangesText {
  title: string;
  body: string;
  stay: string;
  leave: string;
}

export function UnsavedChangesAlert({
  open,
  text,
  onStay,
  onLeave,
}: {
  open: boolean;
  text: UnsavedChangesText;
  /** Seguir editando. También es cerrar el aviso con Escape */
  onStay: () => void;
  /** Salir sin guardar */
  onLeave: () => void;
}) {
  // Al seguir editando, el foco vuelve a lo que lo tenía, como el enlace o el botón que intentó salir.
  // Al salir sin guardar lo pone el destino, como el título de la pantalla nueva (4.8)
  const leaving = useRef(false);
  const returnFocus = useReturnFocus();
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        // Escape es seguir editando
        if (!next) onStay();
      }}
    >
      <AlertDialog.Portal>
        {/* Arriba de cualquier otro diálogo, porque también avisa con el panel de ajustes abierto */}
        <AlertDialog.Overlay className="fixed inset-0 z-60 bg-black/50 backdrop-blur-sm" />
        <AlertDialog.Content
          onOpenAutoFocus={returnFocus.onOpenAutoFocus}
          onCloseAutoFocus={(event) => {
            returnFocus.onCloseAutoFocus(event, leaving.current);
            leaving.current = false;
          }}
          className="animate-rise fixed top-1/2 left-1/2 z-70 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-raised"
        >
          <div className="flex flex-col gap-1">
            <AlertDialog.Title className="text-lg font-bold">{text.title}</AlertDialog.Title>
            <AlertDialog.Description className="text-fg-muted">{text.body}</AlertDialog.Description>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {/* Seguir editando es lo seguro, así que recibe el foco al abrir. Cerrar el aviso es
                seguir editando */}
            <AlertDialog.Cancel asChild>
              <Button variant="secondary">{text.stay}</Button>
            </AlertDialog.Cancel>
            <Button
              variant="danger"
              onClick={() => {
                leaving.current = true;
                onLeave();
              }}
            >
              {text.leave}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
