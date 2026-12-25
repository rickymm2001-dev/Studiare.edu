// @vitest-environment jsdom
// El menú lateral de pregrado en computadora. Toma el lugar de la barra de arriba, junta todo lo que ella tenía, se abate
// y lo recuerda, y dentro de un panel lleva también sus apartados. jsdom no aplica los estilos, así que lo que se esconde
// al abatir se revisa por su marca y por sus nombres
import 'fake-indexeddb/auto';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { House, Receipt } from 'lucide-react';
import { useState } from 'react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { isFeatureEnabled } from '@/config/featureFlags';
import { DataProvider } from '@/data/DataProvider';
import type { Role } from '@/data/schemas/common';
import { makeUser } from '@/data/testing/fixtures';
import { PanelFrame } from '@/features/shared/panels/PanelFrame';
import type { PanelGroup } from '@/features/shared/panels/panelSections';
import { t } from '@/i18n/es-MX';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { navForRole } from '../navigation';
import { PREFERENCES_STORAGE_KEY, readStoredPreferences, usePreferences } from '../preferences';
import { SideNav } from './SideNav';
import { SideNavSlotContext } from './sideNavSlot';
import { NAV_ID } from './BottomNav';

vi.setConfig({ testTimeout: 30_000 });

const navOf = (role: Role) =>
  navForRole(role, (flag) =>
    isFeatureEnabled(flag, { appEnv: 'development', stored: null, audience: 'pregrado' }),
  );
const user = makeUser({ alias: 'Mariana Lopez' });
const GROUPS: readonly PanelGroup[] = [
  {
    title: null,
    sections: [{ id: '', title: 'Inicio del panel', icon: House, Content: () => <p>Resumen</p> }],
  },
  {
    title: 'Dinero',
    sections: [{ id: 'ventas', title: 'Ventas', icon: Receipt, Content: () => <p>Compras</p> }],
  },
];

function Shell({ role, panel }: { role: Role; panel: boolean }) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const collapsed = usePreferences((state) => state.navCollapsed);
  return (
    <>
      <SideNav nav={navOf(role)} home="/" user={user} slotRef={setNode} />
      <main>
        <SideNavSlotContext value={{ node, collapsed }}>
          {panel ? (
            <PanelFrame
              base="/panel"
              label="Menú del panel"
              groups={GROUPS}
              pending={{ ventas: 3 }}
            />
          ) : null}
        </SideNavSlotContext>
      </main>
    </>
  );
}

function show(
  path: string,
  { role = 'student', panel = false }: { role?: Role; panel?: boolean } = {},
) {
  const router = createMemoryRouter([{ path: '*', element: <Shell role={role} panel={panel} /> }], {
    initialEntries: [path],
  });
  render(
    <DataProvider kind="real">
      <RouterProvider router={router} />
    </DataProvider>,
  );
  return router;
}

const side = () => {
  const element = document.querySelector<HTMLElement>('[data-side-nav]');
  if (!element) throw new Error('No está el menú lateral');
  return element;
};
const collapse = () => screen.getByRole('button', { name: shellNavText.side.collapse });
const expand = () => screen.getByRole('button', { name: shellNavText.side.expand });

beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  usePreferences.getState().setNavCollapsed(false);
});

describe('SideNav', () => {
  it('lleva el logotipo, el buscador, las secciones, el tema y Cuenta, y marca la abierta', () => {
    show('/cursos/anatomia');
    // Una imagen por tema. jsdom no esconde la otra
    expect(side().querySelector('[data-side-mark] img')).toHaveAttribute('alt', t.app.logoAlt);
    expect(side().querySelector('[data-side-mark]')?.closest('a')).toHaveAttribute('href', '/');
    expect(screen.getByRole('searchbox', { name: t.nav.search })).toBeEnabled();
    const nav = screen.getByRole('navigation', { name: t.nav.label });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent.trim()),
    ).toEqual([t.navItems.home, shellNavText.nav.catalog, 'Mis cursos', shellNavText.nav.study]);
    const here = within(nav).getByRole('link', { name: shellNavText.nav.catalog });
    expect(here).toHaveAttribute('aria-current', 'page');
    // Tinte suave con texto marino, no la píldora marino de antes
    expect(here).toHaveClass('bg-primary-soft', 'text-topbar-fg');
    expect(here).not.toHaveClass('bg-primary');
    expect(within(nav).getByRole('link', { name: t.navItems.home })).not.toHaveAttribute(
      'aria-current',
    );
    expect(within(nav).getByRole('link', { name: t.navItems.home })).toHaveAttribute(
      'data-tour',
      'nav-home',
    );
    expect(screen.getByRole('button', { name: t.theme.toDark })).toBeVisible();
    expect(screen.getByRole('button', { name: shellNavText.account.title })).toBeVisible();
  });

  it('se abate a solo iconos con su nombre, lo guarda y se vuelve a abrir', async () => {
    const person = userEvent.setup();
    show('/');
    expect(collapse()).toHaveAttribute('aria-expanded', 'true');
    await person.click(collapse());
    expect(expand()).toHaveAttribute('aria-expanded', 'false');
    expect(expand()).toHaveFocus();
    expect(side()).toHaveAttribute('data-collapsed');
    const courses = screen.getByRole('link', { name: shellNavText.nav.catalog });
    expect(courses).toHaveAttribute('aria-label', shellNavText.nav.catalog);
    expect(courses).toHaveAttribute('title', shellNavText.nav.catalog);
    // Lo que lee la app al recargar, antes de pintar
    expect(readStoredPreferences(localStorage).navCollapsed).toBe(true);
    expect(localStorage.getItem(PREFERENCES_STORAGE_KEY)).toContain('"navCollapsed":true');
    await person.click(expand());
    expect(side()).not.toHaveAttribute('data-collapsed');
    expect(readStoredPreferences(localStorage).navCollapsed).toBe(false);
  });

  it('nace abatido si así se dejó', () => {
    usePreferences.getState().setNavCollapsed(true);
    show('/');
    expect(side()).toHaveAttribute('data-collapsed');
  });

  it('el buscador lleva a Buscar tarjetas, y abatido la lupa abre esa pantalla', async () => {
    const person = userEvent.setup();
    const router = show('/');
    await person.type(screen.getByRole('searchbox', { name: t.nav.search }), 'sepsis{Enter}');
    expect(router.state.location.pathname + router.state.location.search).toBe(
      `${SCREENS.explore.path}?q=sepsis`,
    );
    await person.click(collapse());
    expect(screen.queryByRole('searchbox', { name: t.nav.search })).toBeNull();
    await person.click(screen.getByRole('button', { name: t.nav.search }));
    expect(router.state.location.pathname).toBe(SCREENS.explore.path);
    expect(router.state.location.search).toBe('');
  });

  it('Cuenta abre hacia arriba con las secciones del rol', async () => {
    const person = userEvent.setup();
    show('/', { role: 'admin' });
    await person.click(screen.getByRole('button', { name: shellNavText.account.title }));
    const menu = screen.getByRole('navigation', { name: shellNavText.account.title });
    for (const [name, path] of [
      [t.navItems.progress, SCREENS.progress.path],
      [t.navItems.settings, SCREENS.settings.path],
      [panelsNav.admin.nav, panelsNav.paths.admin],
      [panelsNav.instructor.nav, panelsNav.paths.instructor],
    ] as const) {
      expect(within(menu).getByRole('link', { name })).toHaveAttribute('href', path);
    }
    expect(menu.closest('[data-account-panel]')).toHaveClass('bottom-full');
    expect(screen.getByRole('button', { name: t.accounts.access.signOut })).toBeVisible();
  });

  it('un panel pone sus apartados y sus contadores en el mismo menú, sin otro al lado', async () => {
    const person = userEvent.setup();
    const router = show('/panel', { role: 'admin', panel: true });
    const panel = screen.getByRole('navigation', { name: 'Menú del panel' });
    expect(side()).toContainElement(panel);
    expect(document.querySelector('aside')).toBeNull();
    expect(screen.queryByRole('button', { name: panelFrameText.menu })).toBeNull();
    // Las secciones del alumno siguen a la mano
    expect(screen.getByRole('link', { name: 'Mis cursos' })).toBeVisible();
    const pending = `Ventas ${panelFrameText.pending(3)}`;
    await person.click(within(panel).getByRole('link', { name: pending }));
    expect(router.state.location.pathname).toBe('/panel/ventas');
    expect(screen.getByText('Compras')).toBeVisible();
    await person.click(collapse());
    const sales = within(panel).getByRole('link', { name: pending });
    expect(sales).toHaveAttribute('aria-current', 'page');
    expect(sales).toHaveAttribute('title', pending);
    expect(sales.querySelector('[data-side-dot]')).not.toBeNull();
  });
});

describe.runIf(isPregradoBuild())('AppShell con menú lateral', () => {
  let app: RenderedApp | undefined;
  afterEach(async () => {
    cleanup();
    await resetApp(app?.api);
    app = undefined;
  });

  it('en computadora, con sesión, no hay barra de arriba ni dock', async () => {
    app = await renderApp(SCREENS.progress.path);
    expect(await screen.findByRole('heading', { level: 1, name: t.progress.title })).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: shellNavText.account.title })).toBeVisible();
    });
    expect(screen.getAllByRole('navigation', { name: t.nav.label })).toHaveLength(1);
    expect(screen.getAllByRole('searchbox', { name: t.nav.search })).toHaveLength(1);
    expect(document.getElementById(NAV_ID)).toBeNull();
    expect(document.querySelector('.glass.sticky.top-0')).toBeNull();
    expect(side()).toBeVisible();
  });

  it('al salir de la sesión el menú se va', async () => {
    app = await renderApp(SCREENS.home.path);
    await waitFor(() => {
      expect(side()).toBeVisible();
    });
    act(() => {
      usePreferences.setState({ sessionUserId: null });
    });
    await waitFor(() => {
      expect(document.querySelector('[data-side-nav]')).toBeNull();
    });
  });
});
