// @vitest-environment jsdom
// Avisos del service worker. El de que la app ya abre sin conexión sale en la primera visita de cualquiera, así que
// solo se muestra a quien ya está dentro, y espera escondido a que entre. El de versión nueva sale siempre
// (primera-visita-aviso-sin-conexion)
import 'fake-indexeddb/auto';
import { act, cleanup, render, screen } from '@testing-library/react';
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
import { PwaUpdatePrompt } from './PwaUpdatePrompt';

const sw = vi.hoisted(() => ({ needRefresh: false, offlineReady: true }));
vi.mock('virtual:pwa-register/react', async () => {
  const { useState } = await import('react');
  return {
    useRegisterSW: () => ({
      needRefresh: useState(sw.needRefresh),
      offlineReady: useState(sw.offlineReady),
      updateServiceWorker: () => Promise.resolve(),
    }),
  };
});

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 20_000 };

let app: RenderedApp | undefined;
beforeEach(() => {
  sw.needRefresh = false;
  sw.offlineReady = true;
});
afterEach(async () => {
  vi.useRealTimers();
  cleanup();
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

  it('el de versión nueva sale aunque no haya nadie dentro', () => {
    sw.needRefresh = true;
    render(<PwaUpdatePrompt offlineReadyNotice={false} />);
    expect(screen.getByText(t.pwa.updateAvailable)).toBeVisible();
    expect(screen.getByRole('button', { name: t.pwa.reload })).toBeVisible();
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
