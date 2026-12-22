// El aviso de Cerrar sesión (SEGURIDAD.md, B3). Mientras se suben los últimos cambios lo dice, y si algo solo existe en
// este navegador deja elegir. Seguir en la cuenta es lo seguro, así que recibe el foco y es lo que hace Escape.
import { AlertDialog } from 'radix-ui';
import { useEffect, useState } from 'react';
import { useDataApi } from '@/data/context';
import { signOutText } from '@/i18n/lanes/signOut';
import { Button } from '@/ui/components/button';
import { useReturnFocus } from '@/ui/hooks/use-return-focus';
import { leaveKeepingData, useSignOutPhase } from '../signOut';
import { runSignOut } from '../signOutFlow';

/** Casi siempre tarda menos que esto, y un diálogo que aparece y se va enseguida solo distrae */
const SHOW_WORKING_AFTER_MS = 600;

export function SignOutDialog() {
  const api = useDataApi();
  const phase = useSignOutPhase((state) => state.phase);
  const returnFocus = useReturnFocus();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSlow(true);
    }, SHOW_WORKING_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);

  const working = phase === 'working';
  const text = phase === 'failed' ? signOutText.failed : signOutText.pending;
  const { title, body } = working ? signOutText.working : text;
  return (
    <AlertDialog.Root
      // Al pasar de la espera a la pregunta se abre otro, para que el foco caiga en la opción segura
      key={working ? 'working' : 'question'}
      open={working ? slow : phase !== 'idle'}
      onOpenChange={(open) => {
        if (!open && !working) useSignOutPhase.setState({ phase: 'idle' });
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-60 bg-black/50 backdrop-blur-sm" />
        <AlertDialog.Content
          onOpenAutoFocus={returnFocus.onOpenAutoFocus}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
          className="animate-rise fixed top-1/2 left-1/2 z-70 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-raised"
        >
          <div className="flex flex-col gap-1" aria-live="polite">
            <AlertDialog.Title className="text-lg font-bold">{title}</AlertDialog.Title>
            <AlertDialog.Description className="text-fg-muted">{body}</AlertDialog.Description>
          </div>
          {working ? null : (
            <div className="flex flex-col gap-2">
              <AlertDialog.Cancel asChild>
                <Button variant="secondary">{signOutText.pending.cancel}</Button>
              </AlertDialog.Cancel>
              <Button
                onClick={() => {
                  // Si lo que falló fue el borrado, el alumno ya lo había pedido o ya no quedaba nada pendiente
                  void runSignOut(api, { erase: phase === 'failed' });
                }}
              >
                {text.retry}
              </Button>
              <Button variant="secondary" onClick={leaveKeepingData}>
                {signOutText.pending.keep}
              </Button>
              {phase === 'pending' ? (
                <Button
                  variant="danger"
                  onClick={() => {
                    void runSignOut(api, { erase: true });
                  }}
                >
                  {signOutText.pending.erase}
                </Button>
              ) : null}
            </div>
          )}
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
