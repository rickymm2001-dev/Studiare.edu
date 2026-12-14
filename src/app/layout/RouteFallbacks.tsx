import { useEffect } from 'react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { reportClientError } from '@/app/errorReporter';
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
  useEffect(() => {
    if (!notFound) reportClientError('render', error);
  }, [error, notFound]);
  if (notFound) {
    return <NotFoundScreen />;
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
