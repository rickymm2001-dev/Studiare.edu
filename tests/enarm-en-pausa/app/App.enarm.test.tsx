// @vitest-environment jsdom
// Pruebas del ENARM apartadas de src/app/App.test.tsx (D-152). Corren con la audiencia ENARM (npm run test:enarm)
import 'fake-indexeddb/auto';
import { cleanup, render, screen, within } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it } from 'vitest';
import { DataProvider } from '@/data/DataProvider';
import { t } from '@/i18n/es-MX';
import { physicianText } from '@/i18n/physician';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { routes } from '@/app/router';
import { SCREENS } from '@/app/screens';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <DataProvider kind="real">
      <RouterProvider router={router} />
    </DataProvider>,
  );
  return router;
}

afterEach(() => {
  cleanup();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

describe('rutas del ENARM', () => {
  it('el menú del alumno trae sus ocho secciones, Más para el teléfono y Configuración al final, sin Plan, Logros ni Perfil (B3)', async () => {
    renderAt(SCREENS.review.path);
    expect(
      await screen.findByRole('heading', { level: 1, name: t.screens.review.title }),
    ).toBeVisible();
    // El menú en línea de computadora y el dock del teléfono (D-150)
    const [top, dock] = screen.getAllByRole('navigation', { name: t.nav.label });
    expect(top).toBeDefined();
    expect(dock).toBeDefined();
    if (!top || !dock) return;
    expect(
      within(top)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([
      t.navItems.home,
      t.navItems.review,
      t.navItems.outlines,
      t.navItems.simulate,
      t.navItems.progress,
      t.navItems.calendar,
    ]);
    expect(within(top).getByRole('button', { name: t.navItems.more })).toBeInTheDocument();
    expect(
      within(dock)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([t.navItems.home, t.navItems.review, t.navItems.simulate, t.navItems.progress]);
    expect(within(dock).getByRole('button', { name: t.navItems.more })).toBeInTheDocument();
    for (const nav of [top, dock]) {
      for (const gone of ['Plan', 'Logros', 'Perfil']) expect(nav).not.toHaveTextContent(gone);
      // Mazos no es una sección aparte, es una pestaña de Repasar
      expect(nav).not.toHaveTextContent(t.navItems.decks);
    }
  });

  it('carga el área del médico de forma diferida para el rol médico', async () => {
    usePreferences.setState({ role: 'physician' });
    renderAt(SCREENS.questionBank.path);
    expect(
      await screen.findByRole('heading', { level: 1, name: t.screens.questionBank.title }),
    ).toBeVisible();
    for (const nav of screen.getAllByRole('navigation', { name: t.nav.label })) {
      expect(nav).toHaveTextContent(t.navItems.bank);
      expect(nav).not.toHaveTextContent(t.navItems.review);
    }
    // Espera a que el banco demo termine de guardarse. Si la prueba acaba antes, la carga diferida
    // corre con el entorno ya cerrado y Vitest reporta un error de cierre intermitente (D-091)
    expect(
      await screen.findByText(physicianText.bank.emptyTitle, {}, { timeout: 20_000 }),
    ).toBeVisible();
  }, 30_000);

  it('admin sí entra al área médica', async () => {
    usePreferences.setState({ role: 'admin' });
    renderAt(SCREENS.agreement.path);
    expect(
      await screen.findByRole('heading', { level: 1, name: t.screens.agreement.title }),
    ).toBeVisible();
  });
});
