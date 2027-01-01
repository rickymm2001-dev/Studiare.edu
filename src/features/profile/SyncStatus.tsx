// Estado de la sincronización entre dispositivos, en Tu sesión de Perfil (D-095). Dice cuándo fue la
// última, por qué falló si falló, y deja sincronizar al momento. Sin caja gris propia (H06).
import { RefreshCw } from 'lucide-react';
import type { SyncOutcome } from '@/app/syncScheduler';
import { useSyncStatus } from '@/app/syncState';
import { isPregradoBuild } from '@/config/audience';
import { t } from '@/i18n/es-MX';
import { syncVersionText } from '@/i18n/syncVersion';
import { Button } from '@/ui/components/button';
import { useOnlineStatus } from '@/ui/hooks/use-online-status';
import { syncMessage } from './syncMessage';

export function SyncStatus() {
  const { state, syncNow } = useSyncStatus();
  const text = t.cloud.sync;
  // Sin red la última respuesta puede ser buena, y decir Todo al día sería mentira. Dice que no hay conexión y cuándo fue
  // la última buena
  const offline = !useOnlineStatus();
  const outcome: SyncOutcome = offline ? { status: 'failed', failure: 'network' } : state.outcome;
  const message = state.running ? text.running : syncMessage(outcome, state.lastSyncAt);
  const pregrado = isPregradoBuild();
  const details = (
    <>
      <p className="font-semibold">{text.title}</p>
      <p className="text-fg-muted" role="status" aria-live="polite">
        {message}
      </p>
      {state.blockedByNewerVersion === true ? (
        <p className="text-fg-muted">{syncVersionText.profileLine}</p>
      ) : null}
      {!state.running && outcome.status === 'ok' && outcome.rejected > 0 ? (
        <p className="text-fg-muted">{text.rejected(outcome.rejected)}</p>
      ) : null}
      {!state.running && outcome.status === 'ok' && outcome.pulled + outcome.pushed > 0 ? (
        <p className="text-fg-muted">{text.okChanges(outcome.pulled, outcome.pushed)}</p>
      ) : null}
    </>
  );
  const button = (
    <Button
      variant={pregrado ? 'tint' : 'secondary'}
      size={pregrado ? 'sm' : 'md'}
      className={pregrado ? 'max-lg:min-h-touch' : 'self-start'}
      disabled={state.running || syncNow === null}
      onClick={() => {
        void syncNow?.();
      }}
    >
      <RefreshCw aria-hidden />
      {text.syncNow}
    </Button>
  );
  // En pregrado el botón va a la derecha de su estado, y baja si no cabe
  if (pregrado) {
    return (
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3 text-sm">
        <div className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">{details}</div>
        {button}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3 text-sm">
      {details}
      {button}
      <p className="text-xs text-fg-muted">{text.scope}</p>
    </div>
  );
}
