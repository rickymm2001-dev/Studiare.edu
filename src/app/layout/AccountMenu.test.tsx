// @vitest-environment jsdom
// Menú de Cuenta de pregrado y barra del catálogo para quien no entra (replanteo). jsdom no aplica los
// estilos, así que lo que cambia con el ancho se revisa por sus clases.
import 'fake-indexeddb/auto';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it } from 'vitest';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import { DataProvider } from '@/data/DataProvider';
import type { Role } from '@/data/schemas/common';
import { makeUser } from '@/data/testing/fixtures';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { isCatalogPath, navForRole } from '../navigation';
import { usePreferences } from '../preferences';
import { routes } from '../router';
import { screenPath } from '../screens';
import { AccountMenu } from './AccountMenu';
import { BottomNav } from './BottomNav';
import { GuestNav } from './GuestNav';
import { TopNav } from './TopNav';

const pregradoFlags = (flag: FeatureFlag): boolean =>
  isFeatureEnabled(flag, { appEnv: 'development', stored: null, audience: 'pregrado' });
const nav = (role: Role) => navForRole(role, pregradoFlags);
/** Las banderas como salen publicadas, sin las herramientas de desarrollo */
const publishedFlags = (flag: FeatureFlag): boolean =>
  isFeatureEnabled(flag, { appEnv: 'production', stored: null, audience: 'pregrado' });
const user = makeUser({ alias: 'Mariana Lopez' });

function renderIn(element: React.ReactNode, path = '/') {
  const router = createMemoryRouter([{ path: '*', element }], { initialEntries: [path] });
  return render(
    <DataProvider kind="real">
      <RouterProvider router={router} />
    </DataProvider>,
  );
}

afterEach(() => {
  cleanup();
  usePreferences.setState({ sessionUserId: null });
});

describe('barra superior de pregrado', () => {
  it('trae Inicio, Tienda, Mis cursos, Estudio, Progreso y Calendario, sin botón Más, y Tienda activa en /cursos', () => {
    renderIn(<TopNav nav={nav('student')} />, '/cursos/anatomia');
    const bar = screen.getByRole('navigation', { name: t.nav.label });
    expect([...bar.querySelectorAll('a')].map((link) => link.textContent)).toEqual([
      t.navItems.home,
      shellNavText.nav.catalog,
      'Mis cursos',
      shellNavText.nav.study,
      t.navItems.progress,
      t.navItems.calendar,
    ]);
    expect(within(bar).queryByRole('button')).toBeNull();
    expect(within(bar).getByRole('link', { name: shellNavText.nav.catalog })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Enlaces en marino sobre la superficie clara, nada de la pizarra
    expect(bar.querySelector('a')?.className).toContain('text-topbar-fg');
    expect(bar.innerHTML).not.toContain('slate');
  });
});

describe('menú de Cuenta desde la barra', () => {
  it('abre con el nombre, Progreso, Calendario, Invitar, Configuración, Ayuda y Cerrar sesión', async () => {
    const person = userEvent.setup();
    renderIn(<AccountMenu nav={nav('student')} user={user} />);
    const trigger = screen.getByRole('button', { name: shellNavText.account.title });
    await person.click(trigger);
    // Es un panel de navegación propio, con enlaces y un botón, no un menú de Radix (cuida el peso del arranque)
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = await screen.findByRole('navigation', { name: shellNavText.account.title });
    expect(screen.getByText('Mariana Lopez')).toBeVisible();
    const items = within(menu)
      .getAllByRole('link')
      .map((item) => item.textContent);
    expect(items).toEqual([
      t.navItems.progress,
      t.navItems.calendar,
      // Sin saber si gana créditos no se ofrecen
      shellNavText.side.invite,
      t.navItems.settings,
      shellNavText.nav.help,
    ]);
    expect(within(menu).getByRole('link', { name: shellNavText.nav.help })).toHaveAttribute(
      'href',
      shellNavText.paths.help,
    );
    // El recorrido se puede volver a ver desde aquí
    expect(screen.getByRole('button', { name: shellNavText.account.tour })).toBeVisible();
    expect(screen.getByRole('button', { name: t.accounts.access.signOut })).toBeVisible();
    // Escape lo cierra y el foco vuelve al botón
    await person.keyboard('{Escape}');
    expect(screen.queryByRole('navigation', { name: shellNavText.account.title })).toBeNull();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it.each([
    ['instructor', panelsNav.instructor.nav, panelsNav.paths.instructor],
    ['admin', panelsNav.admin.nav, panelsNav.paths.admin],
    ['owner', panelsNav.admin.nav, panelsNav.paths.admin],
  ] as const)('%s ve una sola entrada a su tablero, dicha una vez', async (role, label, path) => {
    const person = userEvent.setup();
    renderIn(<AccountMenu nav={navForRole(role, publishedFlags)} user={user} />);
    await person.click(screen.getByRole('button', { name: shellNavText.account.title }));
    const menu = await screen.findByRole('navigation', { name: shellNavText.account.title });
    const link = within(menu).getByRole('link', { name: label });
    expect(link).toBeVisible();
    expect(link).toHaveAttribute('href', path);
    expect(within(menu).getAllByText(label)).toHaveLength(1);
  });

  it('con más de una entrada el grupo de administración lleva su nombre', async () => {
    const person = userEvent.setup();
    renderIn(<AccountMenu nav={nav('admin')} user={user} />);
    await person.click(screen.getByRole('button', { name: shellNavText.account.title }));
    const menu = await screen.findByRole('navigation', { name: shellNavText.account.title });
    // El nombre del grupo y la entrada al tablero, que se llaman igual
    expect(within(menu).getAllByText(t.navItems.admin)).toHaveLength(2);
    expect(within(menu).getByRole('link', { name: t.screens.demoData.title })).toBeVisible();
  });

  it('Cerrar sesión quita el perfil abierto', async () => {
    const person = userEvent.setup();
    usePreferences.setState({ sessionUserId: user.id });
    renderIn(<AccountMenu nav={nav('student')} user={user} />);
    await person.click(screen.getByRole('button', { name: shellNavText.account.title }));
    await person.click(await screen.findByRole('button', { name: t.accounts.access.signOut }));
    expect(usePreferences.getState().sessionUserId).toBeNull();
  });

  it('se cierra al tocar fuera y al elegir una sección', async () => {
    const person = userEvent.setup();
    renderIn(
      <>
        <AccountMenu nav={nav('student')} user={user} />
        <button type="button">Fuera</button>
      </>,
    );
    const trigger = screen.getByRole('button', { name: shellNavText.account.title });
    await person.click(trigger);
    await person.click(screen.getByRole('button', { name: 'Fuera' }));
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await person.click(trigger);
    await person.click(screen.getByRole('link', { name: t.navItems.settings }));
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('Cuenta en el teléfono', () => {
  it('el dock de pregrado es claro, con borde arriba y texto marino, sin la pizarra', () => {
    renderIn(<BottomNav nav={nav('student')} user={user} />, screenPath('progress'));
    const dock = screen.getByRole('navigation', { name: t.nav.label });
    expect(dock.className).toContain('border-t');
    expect(dock.className).toContain('text-topbar-fg');
    expect(dock.innerHTML).not.toContain('slate');
    // La sección activa conserva la píldora del indicador
    expect(dock.querySelector('[class*="bg-indicator"]')).not.toBeNull();
  });

  it('el quinto lugar del dock es Cuenta y abre la hoja con el mismo contenido', async () => {
    const person = userEvent.setup();
    renderIn(<BottomNav nav={nav('student')} user={user} />, screenPath('progress'));
    const dock = screen.getByRole('navigation', { name: t.nav.label });
    const entries = [...(dock.querySelector('ul')?.children ?? [])].map((li) => li.textContent);
    expect(entries).toEqual([
      t.navItems.home,
      shellNavText.nav.catalog,
      'Mis cursos',
      shellNavText.nav.study,
      shellNavText.account.title,
    ]);
    const button = within(dock).getByRole('button', { name: shellNavText.account.title });
    // Progreso es de Cuenta, así que queda marcada
    expect(button).toHaveAttribute('aria-current', 'true');
    await person.click(button);
    const sheet = await screen.findByRole('dialog', { name: shellNavText.account.title });
    expect(within(sheet).getByText('Mariana Lopez')).toBeVisible();
    for (const label of [
      t.navItems.progress,
      t.navItems.calendar,
      shellNavText.side.invite,
      t.navItems.settings,
      shellNavText.nav.help,
      shellNavText.account.tour,
      t.accounts.access.signOut,
    ]) {
      expect(within(sheet).getByText(label)).toBeVisible();
    }
  });
});

describe('barra de quien no entra, en el catálogo público', () => {
  it('reconoce el catálogo y lo que cuelga de él', () => {
    expect(isCatalogPath('/cursos')).toBe(true);
    expect(isCatalogPath('/cursos/anatomia/bloque-1')).toBe(true);
    expect(isCatalogPath('/cursosx')).toBe(false);
    expect(isCatalogPath('/mis-cursos')).toBe(false);
  });

  it('GuestNav trae Cursos, Entrar y Crear cuenta hacia las rutas de acceso', () => {
    renderIn(<GuestNav />, '/cursos');
    const bar = screen.getByRole('navigation', { name: shellNavText.guest.label });
    expect(within(bar).getByRole('link', { name: shellNavText.nav.catalog })).toHaveAttribute(
      'href',
      '/cursos',
    );
    expect(within(bar).getByRole('link', { name: shellNavText.guest.signIn })).toHaveAttribute(
      'href',
      accessLaneText.paths.signIn,
    );
    expect(within(bar).getByRole('link', { name: shellNavText.guest.signUp })).toHaveAttribute(
      'href',
      accessLaneText.paths.signUp,
    );
  });

  it('en la app, sin sesión, /cursos muestra esa barra y ni el menú del alumno ni el dock', async () => {
    usePreferences.setState({ sessionUserId: null });
    const router = createMemoryRouter(routes, { initialEntries: ['/cursos'] });
    render(
      <DataProvider kind="real">
        <RouterProvider router={router} />
      </DataProvider>,
    );
    const guest = await screen.findByRole('navigation', { name: shellNavText.guest.label });
    expect(within(guest).getByRole('link', { name: shellNavText.guest.signUp })).toBeVisible();
    expect(screen.queryByRole('navigation', { name: t.nav.label })).toBeNull();
    expect(screen.queryByRole('button', { name: shellNavText.account.title })).toBeNull();
  });

  it('una dirección que no existe, sin sesión, lleva la barra del visitante y no el menú del alumno', async () => {
    usePreferences.setState({ sessionUserId: null });
    const router = createMemoryRouter(routes, { initialEntries: ['/inicio'] });
    render(
      <DataProvider kind="real">
        <RouterProvider router={router} />
      </DataProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: t.notFound.title })).toBeVisible();
    const guest = await screen.findByRole('navigation', { name: shellNavText.guest.label });
    expect(within(guest).getByRole('link', { name: shellNavText.guest.signIn })).toBeVisible();
    expect(within(guest).getByRole('link', { name: shellNavText.guest.signUp })).toBeVisible();
    // Cursos sigue a la mano, pero no se marca como la pantalla abierta
    expect(within(guest).getByRole('link', { name: shellNavText.nav.catalog })).not.toHaveAttribute(
      'aria-current',
    );
    // Ni el menú del alumno, ni el dock, ni el buscador, ni el menú de Cuenta
    expect(screen.queryByRole('navigation', { name: t.nav.label })).toBeNull();
    expect(screen.queryByRole('searchbox', { name: t.nav.search })).toBeNull();
    expect(screen.queryByRole('button', { name: shellNavText.account.title })).toBeNull();
    for (const label of [t.navItems.home, 'Mis cursos', shellNavText.nav.study]) {
      expect(screen.queryByRole('link', { name: label })).toBeNull();
    }
  });
});
