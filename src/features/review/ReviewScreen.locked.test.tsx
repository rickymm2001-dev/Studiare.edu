// @vitest-environment jsdom
// Repasar sin un curso activo, en pregrado. El candado cierra el repaso, pero las pestañas de Estudio siguen a la
// mano, para llegar a los mazos y a Buscar, que quedan en consulta, y los ajustes del repaso siguen abriendo, porque
// el Pomodoro y los recordatorios enlazan a /repasar?ajustes
import 'fake-indexeddb/auto';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import type { ToolsAccess } from '@/features/shared/useToolsAccess';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { reviewSettingsPath } from './settings/panelParam';

const access = vi.hoisted((): { current: ToolsAccess } => ({
  current: { open: false, failed: false, retry: () => undefined },
}));

vi.mock('@/features/shared/useToolsAccess', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToolsAccess: (): ToolsAccess => access.current,
}));

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 15_000 };
const lock = contentLaneText.toolsLock;
const settings = t.settingsPage.reviewSettings;

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
  access.current = { open: false, failed: false, retry: () => undefined };
});

describe.runIf(isPregradoBuild())('Repasar sin curso activo', () => {
  it('el candado deja las pestañas de Estudio y el botón de los ajustes', async () => {
    app = await renderApp(SCREENS.review.path);
    expect(await screen.findByText(lock.repasar.title, undefined, WAIT)).toBeVisible();
    const tabs = screen.getByRole('navigation', { name: t.studyTabs.label });
    expect(within(tabs).getByRole('link', { name: t.studyTabs.review })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(tabs).getByRole('link', { name: t.studyTabs.decks })).toHaveAttribute(
      'href',
      SCREENS.decks.path,
    );
    expect(within(tabs).getByRole('link', { name: t.studyTabs.explore })).toHaveAttribute(
      'href',
      SCREENS.explore.path,
    );
    // El repaso sí queda cerrado
    expect(screen.queryByText(t.reviewSetup.title)).toBeNull();

    await userEvent.setup().click(screen.getByRole('button', { name: settings.open }));
    expect(await screen.findByRole('dialog', { name: settings.title }, WAIT)).toBeVisible();
  });

  it('el enlace del Pomodoro a /repasar?ajustes abre los ajustes aunque Repasar tenga candado', async () => {
    app = await renderApp(reviewSettingsPath('pomodoro'));
    const dialog = await screen.findByRole('dialog', { name: settings.title }, WAIT);
    expect(dialog).toBeVisible();
    expect(
      await within(dialog).findByRole('region', { name: t.settings.pomodoroTitle }, WAIT),
    ).toBeVisible();
    expect(screen.getByText(lock.repasar.title)).toBeInTheDocument();
  });

  it('si no se pudo comprobar el acceso también quedan las pestañas y los ajustes', async () => {
    access.current = { open: undefined, failed: true, retry: () => undefined };
    app = await renderApp(SCREENS.review.path);
    expect(await screen.findByText(lock.checkFailedTitle, undefined, WAIT)).toBeVisible();
    expect(screen.getByRole('navigation', { name: t.studyTabs.label })).toBeVisible();
    expect(screen.getByRole('button', { name: settings.open })).toBeVisible();
  });

  it('mientras comprueba el acceso no monta los ajustes, para no montarlos dos veces', async () => {
    access.current = { open: undefined, failed: false, retry: () => undefined };
    app = await renderApp(reviewSettingsPath());
    expect(await screen.findByText(lock.checking, undefined, WAIT)).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: settings.open })).toBeNull();
  });
});
