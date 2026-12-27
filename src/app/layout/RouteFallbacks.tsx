import { useEffect, useState } from 'react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { applyLatestVersion, browserEnvironment } from '@/app/applyLatestVersion';
import { reportClientError } from '@/app/errorReporter';
import { activateNewVersionOnly, recoverNow } from '@/app/moduleRecovery';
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
  useWithoutLandingAddress();
  useNewerVersionMayHaveIt();
  return (
    <section className="mx-auto flex min-h-[calc(100dvh-15.625rem)] max-w-xl flex-col items-center justify-center gap-3 p-4 text-center">
      <title>{t.app.documentTitle(t.notFound.title)}</title>
      {/* Cloudflare contesta 200 con la app en cualquier dirección, así que el buscador no sabe que esta no existe. React
          sube la etiqueta al head */}
      <meta name="robots" content="noindex" />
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

// Quien ya había entrado tiene guardada la versión anterior de la app, que no conoce las páginas que se publicaron después
// (pasó con /resena/noe el 27 de diciembre de 2026). Si hay una versión nueva, se pasa a ella y se recarga, y ahí la
// página ya existe. Sin versión nueva no hace nada, así que no puede ciclar. Al salir de esta pantalla ya no recarga
function useNewerVersionMayHaveIt() {
  useEffect(() => {
    let mounted = true;
    void applyLatestVersion({
      ...browserEnvironment(),
      onlyNewVersion: true,
      stillWanted: () => mounted,
    });
    return () => {
      mounted = false;
    };
  }, []);
}

// index.html trae la dirección de la portada en producción, como canonical y como og:url (scripts/site-files.ts). Una
// página que no existe no la reclama, así que las dos se quitan mientras esta pantalla se ve y se regresan al salir.
// React no las maneja, vienen del HTML
function useWithoutLandingAddress() {
  useEffect(() => {
    const tags = [
      ...document.head.querySelectorAll('link[rel="canonical"], meta[property="og:url"]'),
    ];
    for (const tag of tags) tag.remove();
    return () => {
      document.head.append(...tags);
    };
  }, []);
}

export function RouteErrorScreen() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  // Después de publicar una versión nueva, la pantalla que el alumno aún no había abierto ya no existe en el
  // servidor. En vez de enseñarle un error, la app pasa sola a la versión nueva y recarga, una sola vez. Si vuelve
  // a fallar enseguida se muestra el error con su botón (src/app/staleChunk.ts)
  // Sin conexión el archivo de la pantalla tampoco baja, y no es que haya versión nueva. Se dice que no hay red y no
  // se gasta el intento de actualizar, que sí hará falta cuando la red vuelva
  const stale = !notFound && isStaleChunkError(error);
  const [offline] = useState(() => stale && isOffline());
  const [automatic] = useState(() => stale && !offline && canRecoverFromStaleChunk());
  const [retrying, setRetrying] = useState(false);
  const updating = automatic || retrying;
  useEffect(() => {
    if (offline) return;
    if (automatic) {
      if (beginStaleChunkRecovery()) void recoverNow(error);
    } else if (!notFound) reportClientError('render', error);
  }, [error, notFound, offline, automatic]);
  // Ya se recargó una vez y sigue fallando. No se vuelve a recargar por nada, pero si la versión nueva termina de
  // instalarse mientras se ve el error, se pasa a ella sin que el alumno tenga que hacer algo
  useEffect(() => {
    if (!stale || offline || automatic) return;
    let mounted = true;
    void activateNewVersionOnly(() => mounted);
    return () => {
      mounted = false;
    };
  }, [stale, offline, automatic]);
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
          // Recargar a secas volvería a la misma versión dañada aunque la nueva ya esté lista
          if (stale) {
            setRetrying(true);
            void recoverNow(error);
          } else window.location.reload();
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
