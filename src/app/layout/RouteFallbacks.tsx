import { useEffect, useState } from 'react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { applyLatestVersion } from '@/app/applyLatestVersion';
import { reportClientError } from '@/app/errorReporter';
import { repairDamagedAssets } from '@/app/repairAssets';
import {
  beginStaleChunkRecovery,
  canRecoverFromStaleChunk,
  isOffline,
  isStaleChunkError,
} from '@/app/staleChunk';
import { t } from '@/i18n/core';
import { Button } from '@/ui/components/button';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { ScreenHeader } from './ScreenHeader';

// La página que no existe. El aviso va al centro de la pantalla, a lo ancho y a lo alto, con el título como h1, su
// explicación y el botón marino (lámina 87 del rediseño de Ricardo, igual que el resultado de la compra)
export function NotFoundScreen() {
  return (
    <section className="mx-auto flex min-h-[calc(100dvh-15.625rem)] max-w-xl flex-col items-center justify-center gap-3 p-4 text-center">
      <title>{t.app.documentTitle(t.notFound.title)}</title>
      <h1 tabIndex={-1} className="text-xl font-bold text-fg outline-none">
        {t.notFound.title}
      </h1>
      <p>{t.notFound.description}</p>
      <Button asChild className="min-w-[11.875rem]">
        <Link to="/">{t.notFound.goHome}</Link>
      </Button>
    </section>
  );
}

export function RouteErrorScreen() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  // Después de publicar una versión nueva, la pantalla que el alumno aún no había abierto ya no existe en el
  // servidor. En vez de enseñarle un error, la app pasa sola a la versión nueva y recarga, una sola vez. Si vuelve
  // a fallar enseguida se muestra el error con su botón (src/app/staleChunk.ts)
  // Sin conexión el archivo de la pantalla tampoco baja, y no es que haya versión nueva. Se dice que no hay red y no
  // se gasta el intento de actualizar, que sí hará falta cuando la red vuelva
  const [offline] = useState(() => !notFound && isStaleChunkError(error) && isOffline());
  const [updating] = useState(
    () => !notFound && !offline && isStaleChunkError(error) && canRecoverFromStaleChunk(),
  );
  useEffect(() => {
    if (offline) return;
    if (updating) {
      // Antes de recargar se quita lo dañado de los cachés, o la recarga volvería a servirlo (src/app/repairAssets.ts)
      if (beginStaleChunkRecovery())
        void repairDamagedAssets(error).then(() => applyLatestVersion());
    } else if (!notFound) reportClientError('render', error);
  }, [error, notFound, offline, updating]);
  if (notFound) {
    return <NotFoundScreen />;
  }
  if (offline) {
    return (
      <div className="mx-auto flex max-w-reading flex-col gap-4 p-4">
        <ScreenHeader title={t.routeError.offlineTitle} />
        <ErrorState
          title={t.routeError.offlineHeading}
          description={t.routeError.offlineDescription}
          onRetry={() => {
            window.location.reload();
          }}
        />
      </div>
    );
  }
  if (updating) {
    return (
      <div className="mx-auto flex max-w-reading flex-col gap-4 p-4">
        <ScreenHeader title={t.routeError.updatingTitle} />
        <p className="text-fg-muted">{t.routeError.updatingDescription}</p>
        <LoadingState label={t.routeError.updatingTitle} />
      </div>
    );
  }
  console.error(error);
  return (
    <div className="mx-auto flex max-w-reading flex-col gap-4 p-4">
      <ScreenHeader title={t.routeError.title} />
      <ErrorState
        description={t.routeError.description}
        onRetry={() => {
          window.location.reload();
        }}
      />
    </div>
  );
}

export function InitialLoadingScreen() {
  return (
    <div className="mx-auto max-w-reading p-4">
      <LoadingState />
    </div>
  );
}
