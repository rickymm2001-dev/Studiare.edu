// @vitest-environment jsdom
// Pie de la app en pregrado. Lleva a la Ayuda, al aviso de privacidad, a los términos, a la política de devoluciones
// y al contacto. Sale donde hay barra de la app, con sesión y en la barra del visitante (catálogo, carrito, blog y
// perfil del instructor), y no en la portada ni en las pantallas de entrada, que traen su propio marco
import 'fake-indexeddb/auto';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import { DataProvider } from '@/data/DataProvider';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { helpLaneText } from '@/i18n/lanes/help';
import { legalText } from '@/i18n/legal';
import { landingPath } from '@/i18n/lanes/publicPaths';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { usePreferences } from '../preferences';
import { routes } from '../router';
import { useSession } from '../session';
import { LEGAL_REFUNDS_PATH } from '../routes/legal';
import { AppFooter } from './AppFooter';

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 20_000 };
const text = shellNavText.footer;

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

/** Deja ver en qué quedó la sesión, para revisar el pie cuando ya no está cargando */
function SessionProbe() {
  const session = useSession();
  return <span hidden data-testid="sesion" data-status={session.status} />;
}

function renderSignedOut(path: string) {
  usePreferences.setState({ sessionUserId: null });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <DataProvider kind="real">
      <SessionProbe />
      <RouterProvider router={router} />
    </DataProvider>,
  );
  return router;
}

describe('pie de la app', () => {
  it('enlaza la Ayuda, el aviso, los términos, las devoluciones y el contacto, en ese orden', () => {
    const router = createMemoryRouter([{ path: '*', element: <AppFooter /> }]);
    render(<RouterProvider router={router} />);
    const footer = within(screen.getByRole('contentinfo'));
    const links = within(footer.getByRole('navigation', { name: text.label })).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      [shellNavText.nav.help, '/ayuda'],
      [legalText.links.privacy, SCREENS.privacyNotice.path],
      [legalText.links.terms, SCREENS.terms.path],
      [text.refunds, LEGAL_REFUNDS_PATH],
      [text.contact, '/ayuda#contacto'],
    ]);
    expect(shellNavText.paths.helpContact).toBe('/ayuda#contacto');
  });

  it('va sin dos puntos ni signos de exclamación', () => {
    for (const value of Object.values(text)) expect(value).not.toMatch(/[:!¡]/);
  });
});

describe.runIf(isPregradoBuild())('pie de la app en pregrado, dentro del marco', () => {
  it('con sesión sale al final de la pantalla y Contacto abre esa parte de la Ayuda', async () => {
    app = await renderApp(SCREENS.progress.path);
    const footer = await screen.findByRole('navigation', { name: text.label }, WAIT);
    // Fuera del contenido, para que el salto al contenido y el foco del título no lo cuenten
    expect(footer.closest('main')).toBeNull();
    expect(footer.closest('footer')).not.toBeNull();
    expect(within(footer).getByRole('link', { name: legalText.links.privacy })).toHaveAttribute(
      'href',
      SCREENS.privacyNotice.path,
    );
    await app.router.navigate(shellNavText.paths.helpContact);
    expect(
      await screen.findByRole('heading', { level: 1, name: helpLaneText.title }, WAIT),
    ).toBeVisible();
    expect(screen.getByRole('region', { name: helpLaneText.contact.title })).toBeVisible();
    // El pie sigue en la Ayuda. Llega con carga diferida, así que se espera
    await waitFor(() => {
      expect(screen.getByRole('navigation', { name: text.label })).toBeVisible();
    }, WAIT);
  });

  it.each([
    ['el catálogo público', shellNavText.paths.catalog],
    ['el carrito', shellNavText.paths.cart],
    ['el blog', shellNavText.paths.blog],
    ['el perfil de un instructor', `${shellNavText.paths.instructors}/instructora-de-prueba`],
  ])('sin sesión sale en %s, ya con la sesión resuelta', async (_where, path) => {
    // Con las banderas de esas pantallas prendidas, como en producción, para que ninguna lleve a otra parte
    writeStoredFlags({ courseCart: true, blog: true, instructorProfiles: true });
    const router = renderSignedOut(path);
    // Mientras la sesión carga el marco todavía no sabe que no hay sesión y el pie sale de paso. Se espera el estado
    // final, sin sesión, antes de buscarlo
    await waitFor(() => {
      expect(screen.getByTestId('sesion')).toHaveAttribute('data-status', 'signed-out');
    }, WAIT);
    await screen.findByRole('navigation', { name: shellNavText.guest.label }, WAIT);
    // El pie llega con carga diferida
    await waitFor(() => {
      expect(screen.getByRole('navigation', { name: text.label })).toBeVisible();
    }, WAIT);
    // Y se queda. Antes se iba en cuanto el marco veía que no había sesión
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.getByRole('navigation', { name: text.label })).toBeVisible();
    expect(screen.getByRole('navigation', { name: shellNavText.guest.label })).toBeVisible();
    expect(router.state.location.pathname).toBe(path);
  });

  it('la Ayuda se lee sin sesión, como los textos legales, sin el menú del alumno', async () => {
    renderSignedOut(shellNavText.paths.help);
    expect(
      await screen.findByRole('heading', { level: 1, name: helpLaneText.title }, WAIT),
    ).toBeVisible();
    expect(screen.getByRole('region', { name: helpLaneText.contact.title })).toBeVisible();
    expect(screen.queryByRole('navigation', { name: t.nav.label })).toBeNull();
    expect(screen.queryByRole('button', { name: shellNavText.account.title })).toBeNull();
  });

  it('con sesión, la raíz es Inicio y /portada enseña la portada sin el marco de la app', async () => {
    app = await renderApp(landingPath);
    expect(
      await screen.findByRole('heading', { level: 1, name: /^Lo que estudias hoy/ }, WAIT),
    ).toBeVisible();
    expect(app.router.state.location.pathname).toBe('/portada');
    expect(screen.queryByRole('navigation', { name: text.label })).toBeNull();
    expect(screen.queryByRole('navigation', { name: t.nav.label })).toBeNull();
    expect(screen.queryByRole('button', { name: shellNavText.account.title })).toBeNull();
    // Entrar ya no pide la contraseña, lleva a Inicio
    const entries = screen.getAllByRole('link', { name: t.lanes.landing.pregrado.nav.login });
    expect(entries.map((link) => link.getAttribute('href'))).toEqual(['/', '/']);
  });

  it('la portada y las pantallas de entrada no lo llevan, traen su propio marco', async () => {
    renderSignedOut(SCREENS.home.path);
    expect(
      await screen.findByRole('heading', { level: 1, name: /^Lo que estudias hoy/ }, WAIT),
    ).toBeVisible();
    expect(screen.queryByRole('navigation', { name: text.label })).toBeNull();
    cleanup();
    renderSignedOut(accessLaneText.paths.signIn);
    expect(await screen.findByRole('heading', { level: 1 }, WAIT)).toBeVisible();
    expect(screen.queryByRole('navigation', { name: text.label })).toBeNull();
    expect(screen.queryByRole('navigation', { name: t.nav.label })).toBeNull();
  });
});
