// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS, screenPath } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import { DataProvider } from '@/data/DataProvider';
import { t } from '@/i18n/es-MX';
import { landingLaneText } from '@/i18n/lanes/landing';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { useAccess } from '../accessState';
import { useCloud } from '../cloudState';
import { PREFERENCES_STORAGE_KEY, usePreferences } from '../preferences';
import { routes } from '../router';

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
  vi.unstubAllGlobals();
});

describe('marco con barra pizarra, buscador y menú en línea (D-150)', () => {
  it('la barra lleva el buscador, el menú en línea, el dock del teléfono y el chip del alumno, sin botón de menú lateral', async () => {
    app = await renderApp(SCREENS.home.path);
    const search = await screen.findByRole('searchbox', { name: t.nav.search });
    expect(search).toBeVisible();
    // El menú en línea de computadora y el dock del teléfono, con el mismo nombre
    expect(screen.getAllByRole('navigation', { name: t.nav.label })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /menú lateral/i })).toBeNull();
    // En pregrado el chip del alumno es el menú de Cuenta y en el ENARM el enlace a Configuración
    if (isPregradoBuild()) {
      expect(
        (await screen.findAllByRole('button', { name: shellNavText.account.title })).length,
      ).toBeGreaterThan(0);
    } else {
      expect(await screen.findByRole('link', { name: t.headerStats.profile })).toBeVisible();
    }
    expect(usePreferences.getState().navCollapsed).toBe(false);
    expect(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}').not.toContain(
      '"navCollapsed":true',
    );
  });

  it('el título va en el contenido, en marino, con su explicación a la vista', async () => {
    app = await renderApp(SCREENS.progress.path);
    const title = await screen.findByRole('heading', { level: 1, name: t.progress.title });
    // Sigue en main para el salto al contenido y el foco al navegar
    expect(title.closest('main')).toHaveAttribute('id', 'contenido');
    expect(title).toHaveClass('screen-title');
    expect(title.closest('header')).not.toHaveClass('lg:fixed');
    // Progreso explica otra cosa en pregrado, sin ramas ni subespecialidades (G1)
    const description = isPregradoBuild()
      ? landingLaneText.progress.description
      : t.progress.description;
    expect(screen.getByText(description)).toBeVisible();
    // La racha y el alumno viven en la barra de arriba, no en el encabezado de la pantalla
    const profile = isPregradoBuild()
      ? (await screen.findAllByRole('button', { name: shellNavText.account.title }))[0]
      : await screen.findByRole('link', { name: t.headerStats.profile });
    expect(profile).toBeDefined();
    expect(title.closest('header')).not.toContainElement(profile ?? null);
  });

  it('Completa tu registro va sin barra ni dock, como las pantallas de entrada', async () => {
    app = await renderApp(SCREENS.home.path);
    expect(await screen.findByRole('searchbox', { name: t.nav.search })).toBeVisible();
    act(() => {
      useCloud.setState({
        state: {
          status: 'linked',
          identity: { authId: 'a1', email: 'a@example.com', role: 'student', alias: 'Ana' },
        },
      });
      useAccess.setState({ signup: { status: 'required', userId: 'sin-perfil' } });
    });
    await waitFor(() => {
      expect(screen.queryByRole('searchbox', { name: t.nav.search })).toBeNull();
    });
    expect(screen.queryByRole('navigation', { name: t.nav.label })).toBeNull();
    act(() => {
      useCloud.setState({ state: { status: 'off' } });
      useAccess.setState({ signup: { status: 'none' } });
    });
  });

  it('el buscador de la barra lleva a Buscar tarjetas', async () => {
    const user = userEvent.setup();
    app = await renderApp(SCREENS.home.path);
    const search = await screen.findByRole('searchbox', { name: t.nav.search });
    await user.type(search, 'sepsis{Enter}');
    expect(
      await screen.findByRole('heading', { level: 1, name: t.screens.explore.title }),
    ).toBeVisible();
  });
});

// La clase, el cuestionario y el examen van sin menú, con una flecha para salir (navigation.ts, focusExitOf)
describe.runIf(isPregradoBuild())('marco de enfoque', () => {
  const WAIT = { timeout: 20_000 };
  const FOCUSED = [
    ['/clase/clase-1', '/mis-cursos', 'Mis cursos'],
    ['/cuestionario/cuestionario-1', '/mis-cursos', 'Mis cursos'],
    ['/simulador/bloque-1', '/simulador', shellNavText.focus.exam],
  ] as const;
  const frame = () => document.querySelector('[data-focus-frame]');
  const sideNav = () => document.querySelector('[data-side-nav]');
  const nav = () => screen.queryByRole('navigation', { name: t.nav.label });
  const footer = () => screen.queryByRole('contentinfo');

  it.each(FOCUSED)(
    '%s en computadora va sin menú lateral, dock ni pie, y sale a %s',
    async (path, to, place) => {
      stubViewport('wide');
      writeStoredFlags({ partialExam: true });
      app = await renderApp(path);
      const exit = await screen.findByRole(
        'link',
        { name: shellNavText.focus.backTo(place) },
        WAIT,
      );
      expect(exit).toHaveAttribute('href', to);
      expect(exit.closest('[data-view-bar]')).not.toBeNull();
      expect(frame()).not.toBeNull();
      expect(sideNav()).toBeNull();
      expect(nav()).toBeNull();
      expect(footer()).toBeNull();
    },
    30_000,
  );

  it.each(FOCUSED)(
    '%s en el teléfono lleva la flecha a %s en la barra de arriba, sin dock ni pie',
    async (path, to, place) => {
      stubViewport('narrow');
      writeStoredFlags({ partialExam: true });
      app = await renderApp(path);
      const exit = await screen.findByRole(
        'link',
        { name: shellNavText.focus.backTo(place) },
        WAIT,
      );
      expect(exit).toHaveAttribute('href', to);
      expect(exit.closest('header')).not.toBeNull();
      expect(frame()).not.toBeNull();
      expect(nav()).toBeNull();
      expect(footer()).toBeNull();
    },
    30_000,
  );

  it('una pantalla normal conserva el menú y no lleva la flecha', async () => {
    stubViewport('wide');
    app = await renderApp(SCREENS.progress.path);
    expect(await screen.findByRole('navigation', { name: t.nav.label }, WAIT)).toBeVisible();
    expect(sideNav()).not.toBeNull();
    expect(frame()).toBeNull();
    expect(screen.queryByRole('link', { name: /^Volver a / })).toBeNull();
  }, 30_000);

  it('sin sesión la clase no entra al marco de enfoque', async () => {
    stubViewport('wide');
    usePreferences.setState({ sessionUserId: null });
    const router = createMemoryRouter(routes, { initialEntries: ['/clase/clase-1'] });
    render(
      <DataProvider kind="real">
        <RouterProvider router={router} />
      </DataProvider>,
    );
    await waitFor(() => {
      expect(document.querySelector('#contenido')).not.toBeNull();
    }, WAIT);
    expect(frame()).toBeNull();
    expect(sideNav()).toBeNull();
    expect(
      screen.queryByRole('link', { name: shellNavText.focus.backTo('Mis cursos') }),
    ).toBeNull();
  }, 30_000);

  it('la sesión de repaso sin nada elegido regresa a Repasar con su menú', async () => {
    stubViewport('wide');
    app = await renderApp(shellNavText.paths.reviewSession);
    await waitFor(() => {
      expect(app?.router.state.location.pathname).toBe(screenPath('review'));
    }, WAIT);
    expect(await screen.findByRole('navigation', { name: t.nav.label }, WAIT)).toBeVisible();
    expect(frame()).toBeNull();
  }, 30_000);

  it('el editor de tarjeta va en el marco de enfoque, sin menú, y sale a Repasar', async () => {
    stubViewport('wide');
    app = await renderApp(shellNavText.paths.cardEditor);
    const exit = await screen.findByRole('link', { name: /^Volver a / }, WAIT);
    expect(exit).toHaveAttribute('href', screenPath('review'));
    expect(frame()).not.toBeNull();
    expect(nav()).toBeNull();
  }, 30_000);
});

describe.runIf(isPregradoBuild())('foco al cambiar de pantalla', () => {
  it('el foco llega al título aunque la pantalla lo pinte después', async () => {
    stubViewport('wide');
    app = await renderApp(SCREENS.home.path);
    await userEvent.click(await screen.findByRole('link', { name: t.navItems.progress }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: t.progress.title })).toHaveFocus();
    });
  });

  it('si el título se cambia por otro al cargar, el foco pasa al nuevo, y respeta a quien ya lo movió', async () => {
    stubViewport('wide');
    app = await renderApp(SCREENS.home.path);
    await userEvent.click(await screen.findByRole('link', { name: t.navItems.progress }));
    const title = () => screen.getByRole('heading', { level: 1, name: t.progress.title });
    await waitFor(() => {
      expect(title()).toHaveFocus();
    });
    const swap = () => {
      const old = title();
      old.replaceWith(old.cloneNode(true));
    };
    swap();
    await waitFor(() => {
      expect(title()).toHaveFocus();
    });
    const link = screen.getByRole('link', { name: t.navItems.calendar });
    link.focus();
    swap();
    // El aviso del cambio llega en la siguiente vuelta
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(link).toHaveFocus();
  });
});
