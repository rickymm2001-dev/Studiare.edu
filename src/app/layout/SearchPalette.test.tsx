// @vitest-environment jsdom
// El buscador de la barra del título. Se abre con el botón o con la diagonal, se maneja con el teclado, lleva a las páginas
// de esa persona y busca lo escrito en sus tarjetas
import 'fake-indexeddb/auto';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { isPregradoBuild } from '@/config/audience';
import { isFeatureEnabled } from '@/config/featureFlags';
import { DataProvider } from '@/data/DataProvider';
import type { Role } from '@/data/schemas/common';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { navForRole } from '../navigation';
import { ViewBar } from './ViewBar';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const text = shellNavText.search;

function show(path: string = SCREENS.home.path, role: Role = 'student') {
  const nav = navForRole(role, (flag) =>
    isFeatureEnabled(flag, { appEnv: 'development', stored: null, audience: 'pregrado' }),
  );
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <>
            <ViewBar nav={nav} user={null} slotRef={() => undefined} />
            <textarea aria-label="Apunte" />
          </>
        ),
      },
    ],
    { initialEntries: [path] },
  );
  render(
    <DataProvider kind="real">
      <RouterProvider router={router} />
    </DataProvider>,
  );
  return router;
}
const field = () => screen.findByRole('combobox', { name: text.title });
const where = (router: ReturnType<typeof show>) =>
  router.state.location.pathname + router.state.location.search;

describe('SearchPalette', () => {
  it('la diagonal lo abre con el foco en el campo, y escribir sin acentos encuentra la página', async () => {
    const person = userEvent.setup();
    const router = show();
    await person.keyboard('/');
    const input = await field();
    expect(input).toHaveFocus();
    expect(input).toHaveValue('');
    await person.type(input, 'CONFIGURACION');
    const first = screen.getAllByRole('option')[0];
    expect(first).toHaveTextContent(t.navItems.settings);
    expect(first).toHaveAttribute('aria-selected', 'true');
    expect(input).toHaveAttribute('aria-activedescendant', first?.id);
    await person.keyboard('{Enter}');
    expect(where(router)).toBe(SCREENS.settings.path);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('las flechas mueven la opción y dan la vuelta, y la última busca en sus tarjetas', async () => {
    const person = userEvent.setup();
    const router = show();
    await person.click(screen.getByRole('button', { name: text.title }));
    await person.type(await field(), 'ciclo de Krebs');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: text.cards('ciclo de Krebs') })).toBeVisible();
    await person.clear(await field());
    const all = screen.getAllByRole('option').length;
    expect(all).toBeGreaterThan(5);
    await person.keyboard('{ArrowUp}');
    expect(screen.getAllByRole('option')[all - 1]).toHaveAttribute('aria-selected', 'true');
    await person.keyboard('{ArrowDown}');
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
    await person.type(await field(), 'ciclo de Krebs{Enter}');
    expect(where(router)).toBe(`${SCREENS.explore.path}?q=ciclo%20de%20Krebs`);
  });

  it('no se abre mientras se escribe, con una tecla de control ni en Buscar tarjetas, que usa esa tecla', async () => {
    const person = userEvent.setup();
    show();
    await person.type(screen.getByRole('textbox', { name: 'Apunte' }), 'a/b');
    expect(screen.getByRole('textbox', { name: 'Apunte' })).toHaveValue('a/b');
    await person.click(document.body);
    await person.keyboard('{Control>}/{/Control}');
    expect(screen.queryByRole('dialog')).toBeNull();
    cleanup();
    show(SCREENS.explore.path);
    await person.keyboard('/');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.runIf(isPregradoBuild()).each(['grupo', 'grupo de estudio', 'en vivo', 'EN VIVO'])(
    'lo que vive dentro de Mis cursos lleva ahí con su nombre, %s',
    async (words) => {
      const person = userEvent.setup();
      const router = show();
      await person.keyboard('/');
      await person.type(await field(), words);
      expect(screen.getAllByRole('option')[0]).toHaveTextContent(contentLaneText.nav.myCourses);
      expect(screen.getAllByRole('option')).toHaveLength(2);
      await person.keyboard('{Enter}');
      expect(where(router)).toBe(contentLaneText.paths.myCourses);
    },
  );

  it('Escape lo cierra y el foco vuelve al botón', async () => {
    const person = userEvent.setup();
    show();
    const button = screen.getByRole('button', { name: text.title });
    await person.click(button);
    await field();
    await person.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('solo trae las páginas de su rol con la bandera prendida, sin repetir', async () => {
    const person = userEvent.setup();
    show(SCREENS.home.path, 'admin');
    await person.keyboard('/');
    await field();
    const names = within(screen.getByRole('listbox'))
      .getAllByRole('option')
      .map((option) => option.textContent.trim());
    expect(names).toContain(panelsNav.admin.nav);
    expect(names).not.toContain(shellNavText.nav.blog);
    expect(names).not.toContain(text.exam);
    expect(new Set(names).size).toBe(names.length);
    cleanup();
    show();
    await person.keyboard('/');
    await field();
    expect(screen.queryByRole('option', { name: panelsNav.admin.nav })).toBeNull();
  });

  it.each([
    ['comisiones', 'Administración, Pagos'],
    ['promotores', 'Administración, Pagos'],
    ['regalias', 'Administración, Pagos'],
    ['devoluciones', 'Administración, Ventas'],
    ['compras', 'Administración, Ventas'],
    ['precios', 'Administración, Cursos'],
    ['avisos', 'Administración, Por revisar'],
  ])(
    'lo que se fusionó en un panel se encuentra por su nombre de antes, %s',
    async (word, name) => {
      const person = userEvent.setup();
      show(SCREENS.home.path, 'admin');
      await person.keyboard('/');
      await person.type(await field(), word);
      expect(await screen.findByRole('option', { name })).toBeVisible();
    },
  );

  it('agrupa las secciones, los atajos y los paneles, cada título una vez, y al buscar quedan solo los que traen algo', async () => {
    const person = userEvent.setup();
    const { menu, shortcuts, panels } = text.groups;
    const titles = () =>
      [...screen.getByRole('listbox').children]
        .filter((item) => item.getAttribute('role') === 'presentation')
        .map((item) => item.textContent);
    show(SCREENS.home.path, 'admin');
    await person.keyboard('/');
    const input = await field();
    await screen.findByText(panels);
    expect(titles()).toEqual([menu, shortcuts, panels]);
    const names = screen.getAllByRole('option').map((option) => option.textContent.trim());
    expect(new Set(names).size).toBe(names.length);
    // Ventas se llama así en su apartado, y además sale en los que solo tratan de eso
    await person.type(input, 'ventas');
    expect(titles()).toEqual([panels]);
    cleanup();
    show();
    await person.keyboard('/');
    await field();
    expect(titles()).toEqual([menu, shortcuts]);
  });

  it.runIf(isPregradoBuild()).each(['student', 'instructor'] as const)(
    'cada título sale una vez aunque Mis cursos se encuentre por sus otras palabras, %s',
    async (role) => {
      const person = userEvent.setup();
      show(SCREENS.home.path, role);
      await person.keyboard('/');
      const input = await field();
      if (role === 'instructor') await screen.findByText(text.groups.panels);
      for (const letters of ['en', 'es', 'grupo', 'en vivo']) {
        await person.clear(input);
        await person.type(input, letters);
        const titles = [...screen.getByRole('listbox').children]
          .filter((item) => item.getAttribute('role') === 'presentation')
          .map((item) => item.textContent);
        expect(titles, letters).toContain(text.groups.menu);
        expect(new Set(titles).size, letters).toBe(titles.length);
      }
    },
  );

  it('de un panel trae sus apartados y sus pestañas, y al alumno no le salen', async () => {
    const person = userEvent.setup();
    const router = show(SCREENS.home.path, 'admin');
    await person.keyboard('/');
    await person.type(await field(), 'administracion bitacora');
    const option = await screen.findByRole('option', { name: 'Administración, Bitácora' });
    await person.click(option);
    expect(where(router)).toBe('/admin/ajustes?tab=bitacora');
    cleanup();
    show();
    await person.keyboard('/');
    await person.type(await field(), 'administracion bitacora');
    // Solo queda buscar lo escrito en sus tarjetas
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option')).toHaveTextContent('administracion bitacora');
  });
});
