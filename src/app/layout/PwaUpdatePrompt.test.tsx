// @vitest-environment jsdom
// Avisos del service worker. El de que la app ya abre sin conexión sale en la primera visita de cualquiera, así que
// solo se muestra a quien ya está dentro, y espera escondido a que entre (primera-visita-aviso-sin-conexion). El de versión
// nueva sale para cualquiera, pero solo si la versión nueva no pudo entrar sola. Cuándo entra sola lo prueba
// src/app/autoUpdate.test.ts
import 'fake-indexeddb/auto';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { SCREENS } from '@/app/screens';
import { isPregradoBuild } from '@/config/audience';
import { DataProvider } from '@/data/DataProvider';
import { t } from '@/i18n/core';
import { usePreferences } from '../preferences';
import { routes } from '../router';
import { useUpdateNotice } from '../updateNotice';
import { PwaUpdatePrompt } from './PwaUpdatePrompt';

interface RegisterOptions {
  onNeedReload?: () => void;
  onRegisteredSW?: (url: string, registration: object | undefined) => void;
}
const sw = vi.hoisted(() => ({
  needRefresh: false,
  offlineReady: true,
  options: undefined as RegisterOptions | undefined,
}));
vi.mock('virtual:pwa-register/react', async () => {
  const { useState } = await import('react');
  return {
    useRegisterSW: (options: RegisterOptions) => {
      sw.options = options;
      return {
        needRefresh: useState(sw.needRefresh),
        offlineReady: useState(sw.offlineReady),
        updateServiceWorker: () => Promise.resolve(),
      };
    },
  };
});
const auto = vi.hoisted(() => ({
  applied: false,
  requestUpdate: vi.fn(),
  watchForUpdates: vi.fn(),
}));
vi.mock('../autoUpdate', () => auto);
const applyLatestVersion = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('../applyLatestVersion', async (original) => ({
  ...(await original<object>()),
  applyLatestVersion,
}));

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 20_000 };

let app: RenderedApp | undefined;
beforeEach(() => {
  sw.needRefresh = false;
  sw.offlineReady = true;
  auto.applied = false;
  auto.requestUpdate.mockImplementation((reason: string) => {
    if (!auto.applied) useUpdateNotice.setState({ [reason]: true });
    return Promise.resolve(auto.applied);
  });
});
afterEach(async () => {
  vi.useRealTimers();
  cleanup();
  vi.clearAllMocks();
  useUpdateNotice.setState({ version: false, config: false, replaced: false });
  await resetApp(app?.api);
  app = undefined;
});

describe('aviso de que la app ya abre sin conexión', () => {
  it('no sale a quien no está dentro de la app', () => {
    render(<PwaUpdatePrompt offlineReadyNotice={false} />);
    expect(screen.queryByText(t.pwa.offlineReady)).toBeNull();
  });

  it('sale a quien ya está dentro y se quita solo a los pocos segundos', () => {
    vi.useFakeTimers();
    render(<PwaUpdatePrompt offlineReadyNotice />);
    expect(screen.getByText(t.pwa.offlineReady)).toBeVisible();
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.queryByText(t.pwa.offlineReady)).toBeNull();
  });

  it('escondido espera a que la persona entre, y entonces sale y se quita solo a los pocos segundos', () => {
    // El service worker lo da una sola vez, al instalarse en la primera visita, cuando casi siempre no hay sesión. Quien
    // entra después en la misma página lo ve dentro de la app
    vi.useFakeTimers();
    const { rerender } = render(<PwaUpdatePrompt offlineReadyNotice={false} />);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.queryByText(t.pwa.offlineReady)).toBeNull();
    rerender(<PwaUpdatePrompt offlineReadyNotice />);
    expect(screen.getByText(t.pwa.offlineReady)).toBeVisible();
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.queryByText(t.pwa.offlineReady)).toBeNull();
  });

  it('si deja de verse antes de tiempo, como al cerrar la sesión, vuelve a salir al entrar de nuevo', () => {
    vi.useFakeTimers();
    const { rerender } = render(<PwaUpdatePrompt offlineReadyNotice />);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    rerender(<PwaUpdatePrompt offlineReadyNotice={false} />);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    rerender(<PwaUpdatePrompt offlineReadyNotice />);
    expect(screen.getByText(t.pwa.offlineReady)).toBeVisible();
  });
});

describe('aviso de versión nueva', () => {
  it('sale aunque no haya nadie dentro cuando no pudo entrar sola, y su botón la activa', async () => {
    sw.needRefresh = true;
    render(<PwaUpdatePrompt offlineReadyNotice={false} />);
    expect(await screen.findByText(t.pwa.updateAvailable)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: t.pwa.reload }));
    expect(applyLatestVersion).toHaveBeenCalledTimes(1);
  });

  it('no sale si entra sola', async () => {
    sw.needRefresh = true;
    auto.applied = true;
    render(<PwaUpdatePrompt offlineReadyNotice={false} />);
    await waitFor(() => {
      expect(auto.requestUpdate).toHaveBeenCalledWith('version');
    });
    expect(screen.queryByText(t.pwa.updateAvailable)).toBeNull();
  });

  it('se puede cerrar', async () => {
    sw.needRefresh = true;
    render(<PwaUpdatePrompt offlineReadyNotice={false} />);
    await userEvent.click(await screen.findByRole('button', { name: t.pwa.dismiss }));
    expect(screen.queryByText(t.pwa.updateAvailable)).toBeNull();
  });

  it('sale también en la pestaña que sigue con la anterior cuando otra ya activó la nueva', () => {
    useUpdateNotice.setState({ version: true, replaced: true });
    render(<PwaUpdatePrompt offlineReadyNotice={false} />);
    expect(screen.getByText(t.pwa.updateAvailable)).toBeVisible();
  });

  it('el plugin no recarga esta pestaña por su cuenta cuando otra activa la versión nueva', () => {
    render(<PwaUpdatePrompt offlineReadyNotice={false} />);
    // Sin esta opción, vite-plugin-pwa recarga todas las pestañas abiertas
    expect(sw.options?.onNeedReload).toBeTypeOf('function');
  });

  it('con el service worker registrado vigila las versiones nuevas, y sin él no', async () => {
    render(<PwaUpdatePrompt offlineReadyNotice={false} />);
    sw.options?.onRegisteredSW?.('/sw.js', undefined);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(auto.watchForUpdates).not.toHaveBeenCalled();
    sw.options?.onRegisteredSW?.('/sw.js', {});
    await waitFor(() => {
      expect(auto.watchForUpdates).toHaveBeenCalledTimes(1);
    });
  });
});

describe.runIf(isPregradoBuild())('aviso de sin conexión dentro del marco', () => {
  it('quien llega a la portada sin cuenta no lo ve', async () => {
    usePreferences.setState({ sessionUserId: null });
    const router = createMemoryRouter(routes, { initialEntries: [SCREENS.home.path] });
    render(
      <DataProvider kind="real">
        <RouterProvider router={router} />
      </DataProvider>,
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: /^Estudia ciencias básicas/ }, WAIT),
    ).toBeVisible();
    expect(screen.queryByText(t.pwa.offlineReady)).toBeNull();
  });

  it('el alumno con su sesión abierta sí lo ve', async () => {
    app = await renderApp(SCREENS.progress.path);
    expect(await screen.findByText(t.pwa.offlineReady, undefined, WAIT)).toBeVisible();
  });
});
