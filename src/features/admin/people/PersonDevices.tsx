// Los dispositivos activos de una persona, uno por renglón, y liberar cada uno. El dueño puede además restablecer la
// verificación en dos pasos de alguien del equipo, para quien perdió su teléfono
import { KeyRound, MonitorSmartphone } from 'lucide-react';
import { useState } from 'react';
import type { DirectoryApi, DirectoryRow, PersonDevice } from '@/data/admin/people/directoryTypes';
import { needsMfaRole } from '@/data/cloud/mfa';
import type { Role } from '@/data/schemas/common';
import { peopleLaneText } from '@/i18n/lanes/people';
import { LoadingState } from '@/ui/states/states';
import { resetMfaNote } from '../accountCalls';
import { ActionNote, ConfirmPanel } from '../CourseAdminShared';
import { useActionNote } from '../courseAdminState';
import { failureText } from './failureText';
import { firstText, longDay, personName } from './personText';
import { RetryNotice } from './RetryNotice';
import { usePeopleLoad } from './usePeopleLoad';

const copy = peopleLaneText.device;

const labelOf = (device: PersonDevice) => firstText([device.label], copy.unnamed);

const action =
  'inline-flex min-h-touch items-center gap-2 text-sm font-semibold text-primary-ink hover:underline sm:min-h-9 [&_svg]:size-5 [&_svg]:shrink-0';

export function PersonDevices({
  api,
  person,
  canResetMfa,
  onChanged,
}: {
  api: DirectoryApi;
  person: DirectoryRow;
  canResetMfa: boolean;
  onChanged: () => void;
}) {
  const { state, reload, refresh } = usePeopleLoad(() => api.devices(person.userId), person.userId);
  const [asking, setAsking] = useState<PersonDevice | 'mfa' | null>(null);
  const [busy, setBusy] = useState(false);
  const { note, setNote } = useActionNote();

  const release = async (device: PersonDevice) => {
    setBusy(true);
    const result = await api.releaseDevice(person.userId, device.id);
    setBusy(false);
    setAsking(null);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(result.reason) });
      return;
    }
    setNote({ kind: 'ok', text: copy.released(labelOf(device)) });
    refresh();
    onChanged();
  };

  const resetMfa = async () => {
    setBusy(true);
    const done = await resetMfaNote({ id: person.userId, alias: personName(person) });
    setBusy(false);
    setAsking(null);
    setNote(done);
    onChanged();
  };

  return (
    <div className="flex flex-col">
      {note ? (
        <div className="p-3">
          <ActionNote note={note} />
        </div>
      ) : null}
      {state.status === 'loading' ? <LoadingState label={peopleLaneText.loading} /> : null}
      {state.status === 'failed' ? (
        <div className="p-3">
          <RetryNotice title={failureText(state.reason)} onRetry={reload} />
        </div>
      ) : null}
      {state.status === 'ready' && state.value.length === 0 ? (
        <p className="px-4 pb-2 text-sm text-fg-muted">{copy.none}</p>
      ) : null}
      {state.status === 'ready' && state.value.length > 0 ? (
        <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
          {state.value.map((device) => (
            <li key={device.id} className="flex items-center justify-between gap-3 px-4 py-1">
              <span
                className="min-w-0 text-base break-words text-fg-muted"
                title={device.lastSeenAt ? copy.lastSeen(longDay(device.lastSeenAt)) : undefined}
              >
                {labelOf(device)}
              </span>
              <button
                type="button"
                className={action}
                aria-label={copy.releaseFor(labelOf(device))}
                onClick={() => {
                  setNote(null);
                  setAsking(device);
                }}
              >
                <MonitorSmartphone aria-hidden />
                {copy.release}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {canResetMfa && needsMfaRole(person.role as Role) ? (
        <div className="border-t border-line px-4 py-1">
          <button
            type="button"
            className={action}
            onClick={() => {
              setNote(null);
              setAsking('mfa');
            }}
          >
            <KeyRound aria-hidden />
            {copy.resetMfa}
          </button>
        </div>
      ) : null}
      {asking !== null ? (
        <div className="p-3">
          <ConfirmPanel
            title={asking === 'mfa' ? copy.resetMfa : copy.confirmTitle(labelOf(asking))}
            body={asking === 'mfa' ? copy.resetMfaBody : copy.confirmBody}
            confirmLabel={asking === 'mfa' ? copy.resetMfaConfirm : copy.confirm}
            busy={busy}
            onConfirm={() => void (asking === 'mfa' ? resetMfa() : release(asking))}
            onCancel={() => {
              setAsking(null);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
