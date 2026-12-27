// @vitest-environment jsdom
// La pantalla de error de las rutas. Cuando el error es que el archivo de una pantalla ya no existe, porque se
// publicó una versión nueva, la app pasa sola a esa versión en vez de enseñar el error (src/app/staleChunk.ts)
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStaleChunkRecoveryForTests } from '@/app/staleChunk';
import { t } from '@/i18n/core';

const applyLatestVersion = vi.hoisted(() => vi.fn((..._args: unknown[]) => Promise.resolve()));
const reportClientError = vi.hoisted(() => vi.fn());
vi.mock('@/app/applyLatestVersion', () => ({
  applyLatestVersion,
  browserEnvironment: () => ({ serviceWorker: undefined, reload: vi.fn() }),
}));
vi.mock('@/app/errorReporter', () => ({ reportClientError }));

import { NotFoundScreen, RouteErrorScreen } from './RouteFallbacks';

function renderFailing(error: Error) {
  const router = createMemoryRouter([
    {
      path: '/',
      ErrorBoundary: RouteErrorScreen,
      children: [
        {
          index: true,
          lazy: () => Promise.reject(error),
        },
      ],
    },
  ]);
  render(<RouterProvider router={router} />);
}

describe('RouteErrorScreen', () => {
  beforeEach(() => {
    sessionStorage.clear();
    resetStaleChunkRecoveryForTests();
    applyLatestVersion.mockClear();
    reportClientError.mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('si falta el archivo de una pantalla, pasa sola a la versión nueva y no enseña el error', async () => {
    renderFailing(
      new TypeError('Failed to fetch dynamically imported module: /assets/InviteScreen-abc.js'),
    );
    expect(
      await screen.findByRole('heading', { name: t.routeError.updatingTitle }),
    ).toBeInTheDocument();
    // El efecto corre después de pintar, así que se espera en vez de leerlo en el mismo instante
    await waitFor(() => {
      expect(applyLatestVersion).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText(t.routeError.title)).not.toBeInTheDocument();
    expect(reportClientError).not.toHaveBeenCalled();
  });

  it('si ya lo intentó hace un momento, enseña el error, lo reporta y su botón activa la versión nueva', async () => {
    sessionStorage.setItem('studiare.version.recarga.v1', String(Date.now()));
    renderFailing(
      new TypeError('Failed to fetch dynamically imported module: /assets/InviteScreen-abc.js'),
    );
    expect(await screen.findByRole('heading', { name: t.routeError.title })).toBeInTheDocument();
    await waitFor(() => {
      expect(reportClientError).toHaveBeenCalledTimes(1);
    });
    // Mientras se ve el error solo se espera una versión nueva, sin recargar por recargar
    expect(applyLatestVersion.mock.calls).toEqual([
      [expect.objectContaining({ onlyNewVersion: true })],
    ]);
    fireEvent.click(screen.getByRole('button', { name: t.states.error.retry }));
    expect(
      await screen.findByRole('heading', { name: t.routeError.updatingTitle }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(applyLatestVersion).toHaveBeenCalledTimes(2);
    });
    expect(applyLatestVersion.mock.calls[1]).toEqual([]);
  });

  describe('sin conexión', () => {
    beforeEach(() => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('si el archivo no baja porque no hay red, dice que no hay conexión y no anuncia una versión nueva', async () => {
      renderFailing(
        new TypeError('Failed to fetch dynamically imported module: /assets/InviteScreen-abc.js'),
      );
      expect(
        await screen.findByRole('heading', { level: 1, name: t.routeError.offlineTitle }),
      ).toBeInTheDocument();
      expect(screen.getByText(t.routeError.offlineHeading)).toBeInTheDocument();
      expect(screen.getByText(t.routeError.offlineDescription)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: t.states.error.retry })).toBeInTheDocument();
      expect(screen.queryByText(t.routeError.updatingTitle)).not.toBeInTheDocument();
      expect(screen.queryByText(t.routeError.updatingDescription)).not.toBeInTheDocument();
      // No se gasta el intento de actualizar ni se reporta como error de la app
      await Promise.resolve();
      expect(applyLatestVersion).not.toHaveBeenCalled();
      expect(sessionStorage.getItem('studiare.version.recarga.v1')).toBeNull();
      expect(reportClientError).not.toHaveBeenCalled();
    });

    it('otro error sin conexión sigue siendo el error de siempre', async () => {
      renderFailing(new Error('Cannot read properties of undefined'));
      expect(await screen.findByRole('heading', { name: t.routeError.title })).toBeInTheDocument();
      expect(screen.queryByText(t.routeError.offlineDescription)).not.toBeInTheDocument();
      await waitFor(() => {
        expect(reportClientError).toHaveBeenCalledTimes(1);
      });
    });
  });

  it('otro error enseña la pantalla de error de siempre', async () => {
    renderFailing(new Error('Cannot read properties of undefined'));
    expect(await screen.findByRole('heading', { name: t.routeError.title })).toBeInTheDocument();
    expect(applyLatestVersion).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(reportClientError).toHaveBeenCalledTimes(1);
    });
  });
});

describe('NotFoundScreen', () => {
  const robots = () => document.head.querySelectorAll('meta[name="robots"]');
  const canonicals = () => document.head.querySelectorAll('link[rel="canonical"]');
  const ogUrls = () => document.head.querySelectorAll('meta[property="og:url"]');

  afterEach(() => {
    for (const tag of [...canonicals(), ...ogUrls()]) tag.remove();
  });

  it('pasa sola a la versión nueva si la hay, porque la anterior no conoce las páginas nuevas, y deja de quererlo al salir', () => {
    applyLatestVersion.mockClear();
    const { unmount } = render(
      <MemoryRouter>
        <NotFoundScreen />
      </MemoryRouter>,
    );
    expect(applyLatestVersion).toHaveBeenCalledTimes(1);
    const env = applyLatestVersion.mock.calls[0]?.[0] as {
      onlyNewVersion?: boolean;
      stillWanted?: () => boolean;
    };
    // Solo recarga si una versión nueva toma el control, así una página que de verdad no existe no recarga
    expect(env.onlyNewVersion).toBe(true);
    expect(env.stillWanted?.()).toBe(true);
    unmount();
    expect(env.stillWanted?.()).toBe(false);
  });

  it('le dice al buscador que no la guarde, desde el head', () => {
    const { unmount } = render(
      <MemoryRouter>
        <NotFoundScreen />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: t.notFound.title })).toBeInTheDocument();
    expect(robots()).toHaveLength(1);
    expect(robots()[0]?.getAttribute('content')).toBe('noindex');
    unmount();
    // Al salir, la página que sigue no se queda con el noindex
    expect(robots()).toHaveLength(0);
  });

  it('no reclama la dirección de la portada, ni canónica ni para compartir, y la regresa al salir', () => {
    const link = document.createElement('link');
    link.rel = 'canonical';
    link.href = 'https://studiare.com.mx/';
    const og = document.createElement('meta');
    og.setAttribute('property', 'og:url');
    og.content = 'https://studiare.com.mx/';
    document.head.append(link, og);
    const { unmount } = render(
      <MemoryRouter>
        <NotFoundScreen />
      </MemoryRouter>,
    );
    expect(canonicals()).toHaveLength(0);
    expect(ogUrls()).toHaveLength(0);
    unmount();
    expect(canonicals()).toHaveLength(1);
    expect(canonicals()[0]?.getAttribute('href')).toBe('https://studiare.com.mx/');
    expect(ogUrls()).toHaveLength(1);
    expect(ogUrls()[0]?.getAttribute('content')).toBe('https://studiare.com.mx/');
  });
});
