// Liberar el dispositivo de una cuenta y restablecer su segundo factor, cada uno con su confirmación. Lo usan la tabla de
// cuentas y la tarjeta de una persona
import { KeyRound, MonitorSmartphone } from 'lucide-react';
import { useState } from 'react';
import type { CloudUser } from '@/data/cloud/adminUsers';
import { needsMfaRole } from '@/data/cloud/mfa';
import type { Role } from '@/data/schemas/common';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';

/**
 * Liberar el dispositivo y, para el dueño, restablecer el segundo factor de alguien del equipo. Cada
 * acción cierra sesiones, así que pide confirmarla en el mismo lugar. Nadie las usa consigo mismo
 */
export function AccountActions({
  user,
  isSelf,
  callerRole,
  onReleaseDevice,
  onResetMfa,
}: {
  user: CloudUser;
  isSelf: boolean;
  callerRole: Role;
  onReleaseDevice: (user: CloudUser) => Promise<void>;
  onResetMfa: (user: CloudUser) => Promise<void>;
}) {
  const access = t.accounts.admin;
  const [confirming, setConfirming] = useState<'device' | 'mfa' | null>(null);
  const [busy, setBusy] = useState(false);
  if (isSelf) return null;
  const run = async (action: (user: CloudUser) => Promise<void>) => {
    setBusy(true);
    try {
      await action(user);
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  };
  const canResetMfa = callerRole === 'owner' && needsMfaRole(user.role);
  if (confirming) {
    return (
      <div
        role="group"
        aria-label={
          confirming === 'device'
            ? access.device.releaseLabel(user.alias)
            : access.mfaReset.label(user.alias)
        }
        className="flex flex-col gap-2 rounded-md bg-muted p-3"
      >
        <p className="text-sm">
          {confirming === 'device'
            ? access.device.confirm(user.alias)
            : access.mfaReset.confirm(user.alias)}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="danger"
            disabled={busy}
            onClick={() => void run(confirming === 'device' ? onReleaseDevice : onResetMfa)}
          >
            {access.confirm}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setConfirming(null);
            }}
          >
            {access.cancel}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="secondary"
        aria-label={access.device.releaseLabel(user.alias)}
        onClick={() => {
          setConfirming('device');
        }}
      >
        <MonitorSmartphone aria-hidden />
        {access.device.release}
      </Button>
      {canResetMfa ? (
        <Button
          size="sm"
          variant="secondary"
          aria-label={access.mfaReset.label(user.alias)}
          onClick={() => {
            setConfirming('mfa');
          }}
        >
          <KeyRound aria-hidden />
          {access.mfaReset.action}
        </Button>
      ) : null}
    </div>
  );
}
