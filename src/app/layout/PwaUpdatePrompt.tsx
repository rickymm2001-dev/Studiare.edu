// Registra el service worker y avisa cuando hay versión nueva o cuando la app ya sirve sin conexión.
// Con registerType prompt la versión nueva no se aplica sola al bajar, para no recargar a mitad de un repaso. Aquí se pide
// aplicarla cuando no interrumpa (src/app/autoUpdate.ts), y el aviso sale solo si en ese momento no se pudo.
// El aviso va arriba para no tapar la barra de acciones ni la de guardar de abajo (D-078). El de
// sin conexión se quita solo a los pocos segundos y el de versión nueva espera a que el alumno decida.
// El service worker se instala en la primera visita de cualquiera, así que el de sin conexión solo se muestra a quien
// ya está dentro de la app. A quien llega a la portada o mira la tienda sin cuenta no le dice nada útil. Mientras no se
// puede mostrar queda pendiente, y sale cuando esa persona entra a la app sin haber recargado la página. El service worker
// lo da una sola vez, al instalarse, así que quitarlo mientras está escondido lo perdería para casi todos.
import { RefreshCw, X } from 'lucide-react';
import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { t } from '@/i18n/core';
import { Button } from '@/ui/components/button';
import { applyLatestVersion } from '../applyLatestVersion';
import { requestUpdate, useUpdateNotice, watchForUpdates } from '../updateNotice';
import { NOTICE_STACK_ID } from './noticeStack';

/** Cuánto dura el aviso de que la app ya abre sin conexión */
const OFFLINE_NOTICE_MS = 8000;

export function PwaUpdatePrompt({
  offlineReadyNotice,
}: {
  /** Si el aviso de que la app ya abre sin conexión se puede mostrar. El de versión nueva no depende de esto */
  offlineReadyNotice: boolean;
}) {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
  } = useRegisterSW({
    onRegisteredSW(_url: string, registration: ServiceWorkerRegistration | undefined) {
      if (registration) watchForUpdates();
    },
    // Sin esto el plugin recarga todas las pestañas abiertas en cuanto una activa la versión nueva, aunque alguna vaya a
    // media tarea. Cada pestaña decide por su cuenta en autoUpdate.ts
    onNeedReload: () => undefined,
    onRegisterError(error: unknown) {
      console.warn('No se pudo registrar el service worker', error);
    },
  });

  const updateShown = useUpdateNotice((store) => store.version);
  const replaced = useUpdateNotice((store) => store.replaced);
  useEffect(() => {
    if (needRefresh) requestUpdate('version');
  }, [needRefresh]);

  // Los pocos segundos cuentan solo mientras el aviso se ve. Escondido, espera a que la persona entre
  useEffect(() => {
    if (!offlineReady || updateShown || !offlineReadyNotice) return;
    const timer = window.setTimeout(() => {
      setOfflineReady(false);
    }, OFFLINE_NOTICE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [offlineReady, updateShown, offlineReadyNotice, setOfflineReady]);

  const close = () => {
    useUpdateNotice.setState({ version: false });
    setNeedRefresh(false);
    setOfflineReady(false);
  };
  const offlineShown = offlineReady && offlineReadyNotice;

  // El contenedor y su región viva están siempre. Un aviso que ya llega montado con su texto no lo anuncian
  // de forma fiable los lectores de pantalla, y con la región presente el texto aparece dentro y sí se lee. Los
  // avisos se apilan aquí en flujo vertical (D-146)
  return (
    <div
      id={NOTICE_STACK_ID}
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed inset-x-4 top-[calc(env(safe-area-inset-top)+0.75rem)] z-40 mx-auto flex max-w-reading flex-col gap-2 lg:top-[calc(var(--spacing-topbar)+0.75rem)] lg:right-6 lg:left-auto lg:mx-0 lg:w-auto lg:max-w-md"
    >
      {updateShown || offlineShown ? (
        <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-line bg-surface p-3 shadow-raised">
          <p className="flex-1 text-sm text-fg">
            {updateShown ? t.pwa.updateAvailable : t.pwa.offlineReady}
          </p>
          {updateShown ? (
            <Button
              size="sm"
              onClick={() => {
                // Si otra pestaña ya activó la versión nueva no queda ninguna esperando, y basta con recargar
                if (replaced) window.location.reload();
                else void applyLatestVersion();
              }}
            >
              <RefreshCw aria-hidden />
              {t.pwa.reload}
            </Button>
          ) : null}
          <Button size="icon" variant="ghost" onClick={close} aria-label={t.pwa.dismiss}>
            <X aria-hidden />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
