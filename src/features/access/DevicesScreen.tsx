// Configuración, Dispositivos (A1). Muestra los equipos registrados en la cuenta, hasta dos, y deja dar de baja
// uno que ya no uses. Este equipo no se da de baja desde aquí, para salir de él se cierra la sesión.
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
/** Máximo de dispositivos por cuenta. Solo para el contador, el límite real lo pone el servidor */
export const DEVICES_SHOWN_MAX = 2;

type Load =
  { status: 'loading' } | { status: 'failed' } | { status: 'ready'; devices: RegisteredDevice[] };

async function fetchDevices(): Promise<Load> {
  const client = await loadCloud();
  if (!client) return { status: 'failed' };
  const result = await listMyDevices(client);
  return result.ok ? { status: 'ready', devices: result.devices } : { status: 'failed' };
}

export function DevicesScreen() {
  const cloud = useCloud((store) => store.state);
  const linked = cloud.status === 'linked';
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const here = getDeviceId();

  // Cada baja suma uno para volver a leer la lista
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    if (!linked) return;
    let stopped = false;
    void fetchDevices().then((next) => {
      if (!stopped) setLoad(next);
    });
    return () => {
      stopped = true;
    };
  }, [linked, reloads]);

  const release = async (deviceId: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const client = await loadCloud();
      const result = client ? await releaseMyDevice(client, deviceId) : { ok: false as const };
      setConfirming(null);
      setMessage(result.ok ? text.released : text.releaseFailed);
      if (result.ok) setReloads((count) => count + 1);
    } finally {
      setBusy(false);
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
              <CardDescription>
                {text.count(load.devices.length, DEVICES_SHOWN_MAX)}
              </CardDescription>
            ) : null}
          </CardHeader>
          {load.status === 'loading' ? <p role="status">{text.loading}</p> : null}
          {load.status === 'failed' ? (
            <p role="alert" className="text-danger">
              {text.loadFailed}
            </p>
          ) : null}
          {load.status === 'ready' && load.devices.length === 0 ? <p>{text.empty}</p> : null}
          {load.status === 'ready' ? (
            <ul className="flex flex-col gap-3">
              {load.devices.map((device) => {
                const isHere = device.deviceId === here;
                const label = device.label || text.unknownLabel;
                return (
                  <li
                    key={device.deviceId}
                    className="flex flex-col gap-2 rounded-md border border-line p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">
                          {label}
                          {isHere ? ` (${text.current})` : ''}
                        </p>
                        <p className="text-sm text-fg-muted">
                          {text.added(shortDate(device.createdAt))}
                          {device.lastSeenAt > 0
                            ? `. ${text.lastSeen(shortDate(device.lastSeenAt))}`
                            : ''}
                        </p>
                      </div>
                      {isHere ? (
                        <p className="text-sm text-fg-muted">{text.currentHint}</p>
                      ) : confirming === device.deviceId ? null : (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setConfirming(device.deviceId);
                            setMessage(null);
                          }}
                        >
                          {text.release}
                        </Button>
                      )}
                    </div>
                    {confirming === device.deviceId ? (
                      <div className="flex flex-col gap-2">
                        <p className="text-sm">{text.releaseConfirm(label)}</p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                              void release(device.deviceId);
                            }}
                          >
                            {busy ? text.releasing : text.releaseYes}
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                              setConfirming(null);
                            }}
                          >
                            {text.releaseNo}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
          <p role="status" className="min-h-5 text-sm text-fg-muted">
            {message}
          </p>
          <Button asChild variant="link" className="self-start">
            <Link to={accessLaneText.paths.changePassword}>{text.changePassword}</Link>
          </Button>
        </Card>
      )}
    </>
  );
}
