// @vitest-environment jsdom
// Primera visita (nuevo-banderas-primera-visita). Cuando la primera copia de banderas del servidor llega a un navegador
// que no tenía ninguna, el marco vuelve a montar la pantalla abierta con ellas, sin el aviso de configuración nueva y
// sin recargar. La barra del visitante también las toma. Las pantallas de entrada y las que la persona ya empezó a usar
// se quedan como están hasta que cambia de pantalla, para no borrar lo que escribió
import 'fake-indexeddb/auto';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { readStoredFlags, writeStoredFlags } from '@/config/featureFlags';
import { DataProvider } from '@/data/DataProvider';
import { t } from '@/i18n/core';
import { t as screensText } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { useConfigUpdate } from '../configUpdate';
import { usePreferences } from '../preferences';
import { routes } from '../router';

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 20_000 };

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
  useConfigUpdate.setState({ pending: false, flagsRevision: 0, screensRevision: 0 });
});

function renderSignedOut(path: string) {
  usePreferences.setState({ sessionUserId: null });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <DataProvider kind="real">
      <RouterProvider router={router} />
    </DataProvider>,
  );
  return router;
}

/** Lo que hace CloudBridge cuando llega la primera copia y cambia algo de lo que se ve */
function firstCopyArrives(flags: Parameters<typeof writeStoredFlags>[0]) {
  act(() => {
    writeStoredFlags(flags);
    useConfigUpdate.getState().bumpFlags();
    useConfigUpdate.getState().refreshScreens();
  });
}

describe.runIf(isPregradoBuild())('primera copia de banderas en el marco', () => {
  it('la tienda abierta y la barra del visitante se vuelven a pintar con las banderas del servidor, sin aviso', async () => {
    expect(readStoredFlags()).toBeNull();
    const router = renderSignedOut(shellNavText.paths.catalog);
    const guest = await screen.findByRole('navigation', { name: shellNavText.guest.label }, WAIT);
    expect(await screen.findByRole('heading', { level: 1 }, WAIT)).toBeVisible();
    // Sin copia, en desarrollo el carrito y el blog nacen apagados: el catálogo de siempre y sin Blog en la barra
    expect(document.querySelector('[data-course-catalog]')).toBeNull();
    expect(within(guest).queryByRole('link', { name: shellNavText.nav.blog })).toBeNull();

    firstCopyArrives({ courseCart: true, blog: true });

    await waitFor(() => {
      expect(document.querySelector('[data-course-catalog]')).not.toBeNull();
    }, WAIT);
    expect(
      within(screen.getByRole('navigation', { name: shellNavText.guest.label })).getByRole('link', {
        name: shellNavText.nav.blog,
      }),
    ).toBeVisible();
    expect(screen.queryByText(t.configUpdate.title)).toBeNull();
    expect(router.state.location.pathname).toBe(shellNavText.paths.catalog);
  });

  it('en Entrar no se vuelve a montar la pantalla, para no borrar lo que ya se escribió', async () => {
    renderSignedOut(accessLaneText.paths.signIn);
    const email = await screen.findByLabelText(accessLaneText.email.label, undefined, WAIT);
    await userEvent.type(email, 'ana@prueba.invalid');
    firstCopyArrives({ courseCart: true, blog: true });
    expect(screen.getByLabelText(accessLaneText.email.label)).toHaveValue('ana@prueba.invalid');
    expect(screen.queryByText(t.configUpdate.title)).toBeNull();
  });

  it('un formulario a medias en otra pantalla conserva lo que ya se escribió, y la que sigue abre con la copia', async () => {
    // Como el cupón del carrito, la reseña de egresados o el pago. Aquí, editar el perfil
    const rendered = await renderApp(SCREENS.settings.path);
    app = rendered;
    await userEvent.click(
      await screen.findByRole('button', { name: screensText.settingsPage.profile.edit }, WAIT),
    );
    const alias = screen.getByLabelText(screensText.onboarding.alias);
    await userEvent.clear(alias);
    await userEvent.type(alias, 'Ana con cambios');
    firstCopyArrives({ courseCart: true, blog: true });
    expect(screen.getByLabelText(screensText.onboarding.alias)).toHaveValue('Ana con cambios');
    expect(screen.queryByText(t.configUpdate.title)).toBeNull();

    // Al cambiar de pantalla se aplica lo pendiente. Quien sale sin guardar llega a la tienda con el carrito de la copia
    await act(() => rendered.router.navigate(shellNavText.paths.catalog));
    const warning = await screen.findByRole(
      'alertdialog',
      { name: screensText.settingsPage.unsaved.title },
      WAIT,
    );
    await userEvent.click(
      within(warning).getByRole('button', { name: screensText.settingsPage.unsaved.leave }),
    );
    await waitFor(() => {
      expect(document.querySelector('[data-course-catalog]')).not.toBeNull();
    }, WAIT);
    expect(screen.queryByText(t.configUpdate.title)).toBeNull();
  });
});
