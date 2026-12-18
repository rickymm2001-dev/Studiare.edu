// Configuración, Dispositivos. Es el historial de dónde se ha abierto la cuenta. Ya no hay tope ni que registrar
// equipos, porque la cuenta solo puede estar abierta en uno a la vez y el último en entrar gana. Sirve para
// reconocer los equipos propios y quitar de la lista uno que ya no uses (volverá a pedir código).
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useCloud } from '@/app/cloudState';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { loadCloud } from '@/data/cloud/client';
import { getDeviceId } from '@/data/cloud/device';
import { listMyDevices, releaseMyDevice, type RegisteredDevice } from '@/data/cloud/devices';
import { accessLaneText } from '@/i18n/lanes/access';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { shortDate } from './accessHelpers';

const text = accessLaneText.devices;

export type Load =
  { status: 'loading' } | { status: 'failed' } | { status: 'ready'; devices: RegisteredDevice[] };

async function fetchDevices(): Promise<Load> {
  const client = await loadCloud();
  if (!client) return { status: 'failed' };
  const result = await listMyDevices(client, getDeviceId());
  return result.ok ? { status: 'ready', devices: result.devices } : { status: 'failed' };
}

export interface DevicesScreenProps {
  /** Se pasa en pruebas. Por omisión lee el historial de la nube */
  loadDevices?: () => Promise<Load>;
}

export function DevicesScreen({ loadDevices = fetchDevices }: DevicesScreenProps = {}) {
  const cloud = useCloud((store) => store.state);
  const linked = cloud.status === 'linked';
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [busy, setBusy] = useState<number | null>(null);
  // El equipo que se está por quitar. Pide confirmar antes
  const [confirming, setConfirming] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Cada baja suma uno para volver a leer la lista
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    if (!linked) return;
    let stopped = false;
    void loadDevices()
      .catch((): Load => ({ status: 'failed' }))
      .then((next) => {
        if (!stopped) setLoad(next);
      });
    return () => {
      stopped = true;
    };
  }, [linked, reloads, loadDevices]);

  const remove = async (id: number) => {
    setBusy(id);
    setConfirming(null);
    setMessage(null);
    try {
      const client = await loadCloud();
      const result = client ? await releaseMyDevice(client, id) : { ok: false as const };
      setMessage(result.ok ? text.removed : text.removeFailed);
      if (result.ok) setReloads((count) => count + 1);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <ScreenHeader title={text.title} description={text.description} />
      {!linked ? (
        <Card aria-labelledby="dispositivos-sin-sesion">
          <CardHeader>
            <CardTitle id="dispositivos-sin-sesion">{text.signedOut}</CardTitle>
          </CardHeader>
          <Button asChild className="self-start">
            <Link to={accessLaneText.paths.signIn}>{accessLaneText.signIn.submit}</Link>
          </Button>
        </Card>
      ) : (
        <Card aria-labelledby="dispositivos-lista">
          <CardHeader>
            <CardTitle id="dispositivos-lista">{text.title}</CardTitle>
            {load.status === 'ready' ? (
              <CardDescription>{text.count(load.devices.length)}</CardDescription>
            ) : null}
          </CardHeader>
          {load.status === 'loading' ? <p role="status">{text.loading}</p> : null}
          {load.status === 'failed' ? (
            <div className="flex flex-col items-start gap-2">
              <p role="alert" className="text-danger">
                {text.loadFailed}
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setLoad({ status: 'loading' });
                  setReloads((count) => count + 1);
                }}
              >
                {text.retry}
              </Button>
            </div>
          ) : null}
          {load.status === 'ready' && load.devices.length === 0 ? <p>{text.empty}</p> : null}
          {load.status === 'ready' ? (
            <ul className="flex flex-col gap-3">
              {[...load.devices]
                .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
                .map((device) => (
                  <li key={device.id} className="rounded-md border border-line p-4">
                    <p className="font-semibold">
                      {device.label || text.unknownLabel}
                      {device.isCurrent ? ` (${text.current})` : ''}
                    </p>
                    <p className="text-sm text-fg-muted">
                      {text.added(shortDate(device.createdAt))}
                      {device.lastSeenAt > 0
                        ? `. ${text.lastSeen(shortDate(device.lastSeenAt))}`
                        : ''}
                    </p>
                    {device.isCurrent ? (
                      <p className="text-sm text-fg-muted">{text.currentHint}</p>
                    ) : (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {confirming === device.id ? (
                          <>
                            <p className="w-full text-sm font-medium">{text.removeConfirm}</p>
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={busy !== null}
                              onClick={() => {
                                void remove(device.id);
                              }}
                            >
                              {text.removeYes}
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setConfirming(null);
                              }}
                            >
                              {text.removeNo}
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={busy !== null}
                            onClick={() => {
                              setConfirming(device.id);
                            }}
                          >
                            {busy === device.id ? text.removing : text.remove}
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
            </ul>
          ) : null}
          <p className="text-sm text-fg-muted">{text.removeHint}</p>
          <p role="status" className="min-h-5 text-sm text-fg-muted">
            {message}
          </p>
          <p className="text-sm text-fg-muted">{text.notYours}</p>
          <Button asChild variant="link" className="self-start">
            <Link to={accessLaneText.paths.changePassword}>{text.changePassword}</Link>
          </Button>
        </Card>
      )}
    </>
  );
}
