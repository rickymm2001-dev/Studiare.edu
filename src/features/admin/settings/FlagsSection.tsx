// Funciones, la primera parte de Funciones y reglas. Cada bandera de lanzamiento que aplica a esta construcción, con su
// nombre, lo que hace y cómo está. Prender o apagar pide confirmar y pasa por una función de la base que acepta solo esta
// lista y deja su renglón en la bitácora. Si el servidor todavía no tiene esa función, todo se ve y nada se cambia
import { useState } from 'react';
import { writeStoredFlags, type StoredFlags } from '@/config/featureFlags';
import type { AdminSettingsApi } from '@/data/admin/settings/types';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice } from '../CourseAdminShared';
import { failureText, useActionNote, useCourseAdminLoad } from '../courseAdminState';
import { flagRows, type FlagRow } from './flagCatalog';

const copy = adminSettingsText.flags;

export function FlagsSection({
  api,
  writable,
  onUnavailable,
}: {
  api: Pick<AdminSettingsApi, 'readFlags' | 'setFlag'>;
  /** false cuando ya se supo que el servidor no tiene las funciones para guardar */
  writable: boolean;
  onUnavailable: () => void;
}) {
  const flags = useCourseAdminLoad(() => api.readFlags(), 'flags');
  // Lo que regresó la última escritura. Manda sobre lo leído al abrir
  const [saved, setSaved] = useState<StoredFlags | null>(null);
  const [asking, setAsking] = useState<FlagRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { note, setNote } = useActionNote();

  if (flags.state.status === 'loading') return <LoadingState />;
  if (flags.state.status === 'failed') {
    return <FailureNotice failure={flags.state.failure} onRetry={flags.reload} />;
  }
  const groups = flagRows(saved ?? flags.state.value);

  // Una que el servidor lee por su cuenta y no tiene guardada está apagada para él, aunque la app la muestre prendida.
  // Lo que se ofrece entonces es prenderla, que la guarda
  const isOn = (row: FlagRow) => row.enabled && !row.serverUnsaved;

  const confirm = async (row: FlagRow) => {
    const next = !isOn(row);
    setBusy(true);
    setError(null);
    const result = await api.setFlag(row.flag, next);
    setBusy(false);
    if (result.ok) {
      setSaved(result.value);
      // La copia de este navegador queda igual que el servidor, que es de donde lee toda la app. Sin esto el admin
      // seguiría viendo el valor de antes en su propia sesión hasta la siguiente sincronización
      writeStoredFlags(result.value);
      setAsking(null);
      setNote({
        kind: 'ok',
        text: `${(next ? copy.turnedOn : copy.turnedOff)(row.name)} ${copy.reloadHint}`,
      });
      return;
    }
    if (result.reason === 'unavailable') {
      setAsking(null);
      onUnavailable();
      return;
    }
    setError(failureText(result));
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-sm text-fg-muted">{copy.intro}</p>
      <ActionNote note={note} />
      {groups.map((group) => (
        <section
          key={group.group}
          aria-labelledby={`funciones-${group.group}`}
          className="flex flex-col gap-2"
        >
          <h3 id={`funciones-${group.group}`} className="text-base font-bold">
            {group.title}
          </h3>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {group.rows.map((row) => (
              <li
                key={row.flag}
                className="flex flex-col gap-3 rounded-lg border border-line p-3 sm:p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{row.name}</span>
                      {row.serverUnsaved ? (
                        <Badge variant="warning">{copy.serverUnsaved}</Badge>
                      ) : (
                        <>
                          <Badge variant={row.enabled ? 'success' : 'neutral'}>
                            {row.enabled ? copy.on : copy.off}
                          </Badge>
                          {row.stored ? null : <Badge>{copy.factory}</Badge>}
                        </>
                      )}
                    </span>
                    <span className="text-sm text-fg-muted">{row.what}</span>
                  </div>
                  {writable ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={(isOn(row) ? copy.turnOffFor : copy.turnOnFor)(row.name)}
                      disabled={busy}
                      onClick={() => {
                        setNote(null);
                        setError(null);
                        setAsking(row);
                      }}
                    >
                      {isOn(row) ? copy.turnOff : copy.turnOn}
                    </Button>
                  ) : null}
                </div>
                {asking?.flag === row.flag ? (
                  <ConfirmPanel
                    title={(isOn(row) ? copy.confirmOffTitle : copy.confirmOnTitle)(row.name)}
                    body={isOn(row) ? copy.confirmOff : copy.confirmOn}
                    confirmLabel={isOn(row) ? copy.turnOff : copy.turnOn}
                    tone={isOn(row) ? 'danger' : 'primary'}
                    busy={busy}
                    error={error}
                    onConfirm={() => {
                      void confirm(row);
                    }}
                    onCancel={() => {
                      setAsking(null);
                      setError(null);
                    }}
                  >
                    {row.warning ? (
                      <p className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">
                        {row.warning}
                      </p>
                    ) : null}
                  </ConfirmPanel>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="m-0 text-sm text-fg-muted">{copy.hiddenNote}</p>
    </div>
  );
}
