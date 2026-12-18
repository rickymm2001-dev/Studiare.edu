// @vitest-environment jsdom
// Pie de la app en pregrado. Lleva a la Ayuda, al aviso de privacidad, a los términos, a la política de devoluciones
// y al contacto. Sale donde hay barra de la app, con sesión y en el catálogo público, y no en la portada ni en las
// pantallas de entrada, que traen su propio marco
import 'fake-indexeddb/auto';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { DataProvider } from '@/data/DataProvider';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { helpLaneText } from '@/i18n/lanes/help';
import { landingLaneText } from '@/i18n/lanes/landing';
import { legalText } from '@/i18n/legal';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { usePreferences } from '../preferences';
import { routes } from '../router';
import { LEGAL_REFUNDS_PATH } from '../routes/legal';
import { AppFooter, FOOTER_CONTACT_PATH } from './AppFooter';

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 20_000 };
const text = shellNavText.footer;

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

function renderSignedOut(path: string) {
  usePreferences.setState({ sessionUserId: null });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <DataProvider kind="real">
      <RouterProvider router={router} />
    </DataProvider>,
  );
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
    expect(FOOTER_CONTACT_PATH).toBe('/ayuda#contacto');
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
    await app.router.navigate(FOOTER_CONTACT_PATH);
    expect(
      await screen.findByRole('heading', { level: 1, name: helpLaneText.title }, WAIT),
    ).toBeVisible();
    expect(screen.getByRole('region', { name: helpLaneText.contact.title })).toBeVisible();
    // El pie sigue en la Ayuda. Llega con carga diferida, así que se espera
    await waitFor(() => {
      expect(screen.getByRole('navigation', { name: text.label })).toBeVisible();
    }, WAIT);
  });

  it('sin sesión sale en el catálogo público', async () => {
    renderSignedOut(shellNavText.paths.catalog);
    await screen.findByRole('navigation', { name: shellNavText.guest.label }, WAIT);
    // El pie llega con carga diferida, y la pantalla puede volver a pintarse mientras baja lo suyo
    await waitFor(() => {
      expect(screen.getByRole('navigation', { name: text.label })).toBeVisible();
    }, WAIT);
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

  it('la portada y las pantallas de entrada no lo llevan, traen su propio marco', async () => {
    renderSignedOut(SCREENS.home.path);
    expect(
      await screen.findByRole('heading', { level: 1, name: landingLaneText.pregrado.title }, WAIT),
    ).toBeVisible();
    expect(screen.queryByRole('navigation', { name: text.label })).toBeNull();
    cleanup();
    renderSignedOut(accessLaneText.paths.signIn);
    expect(await screen.findByRole('heading', { level: 1 }, WAIT)).toBeVisible();
    expect(screen.queryByRole('navigation', { name: text.label })).toBeNull();
    expect(screen.queryByRole('navigation', { name: t.nav.label })).toBeNull();
  });
});
