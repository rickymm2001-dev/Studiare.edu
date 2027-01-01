// @vitest-environment jsdom
// Configuración en pregrado. Sin la suscripción del ENARM ni su mes gratis por invitar, y en Privacidad solo los
// permisos de lo que existe aquí. Los ajustes que son del ENARM se prueban en tests/enarm-en-pausa
import 'fake-indexeddb/auto';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePreferences } from '@/app/preferences';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { currentConsents } from '@/data/usecases/profile';
import { consentTexts, privacyHint } from '@/i18n/consents';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { settingsTabsText } from '@/i18n/lanes/settingsTabs';
import { studentSyncTexts } from '@/i18n/studentSync';

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };

let app: RenderedApp | undefined;
afterEach(async () => {
  cleanup();
  await resetApp(app?.api);
  app = undefined;
});

describe.runIf(isPregradoBuild())('Configuración en pregrado', () => {
  it('no muestra el plan del ENARM ni su mes gratis por invitar, y sí los datos de la cuenta', async () => {
    app = await renderApp(SCREENS.settings.path);
    expect(
      await screen.findByRole('tab', { name: settingsTabsText.tabs.perfil }, WAIT),
    ).toBeVisible();
    expect(screen.queryByRole('region', { name: t.settingsPage.plan.title })).toBeNull();
    expect(screen.queryByRole('region', { name: t.b7.referral.title })).toBeNull();
    // Ningún enlace de la página lleva a la suscripción
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href') ?? '');
    expect(links.filter((href) => href.startsWith(SCREENS.subscription.path))).toEqual([]);
  });

  it('sin sesión invita a entrar a la cuenta, no a la bienvenida del ENARM', async () => {
    app = await renderApp(SCREENS.settings.path);
    await screen.findByRole('tab', { name: settingsTabsText.tabs.perfil }, WAIT);
    act(() => {
      usePreferences.setState({ sessionUserId: null });
    });
    const link = await screen.findByRole('link', { name: 'Entrar' }, WAIT);
    expect(link).toHaveAttribute('href', accessLaneText.paths.signIn);
    expect(screen.getByRole('heading', { name: 'Entra a tu cuenta para continuar' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Ir a la bienvenida' })).toBeNull();
  });

  it('en Privacidad solo están los permisos que aquí sirven de algo, sin el puntaje oficial', async () => {
    app = await renderApp(`${SCREENS.settings.path}#privacidad`);
    const card = within(
      await screen.findByRole('region', { name: t.settings.privacy.consentsTitle }, WAIT),
    );
    const [improvement, analytics, ...others] = card.getAllByRole('switch');
    expect(improvement).toHaveAccessibleName(consentTexts.purposes.anonymized_improvement[0]);
    expect(analytics).toHaveAccessibleName(consentTexts.purposes.product_analytics[0]);
    expect(others).toEqual([]);
    expect(card.getByText(privacyHint('anonymized_improvement'))).toBeVisible();
    expect(card.queryByText(studentSyncTexts.officialScoreStaysHere)).toBeNull();
    expect(card.queryByRole('link', { name: t.settingsPage.privacy.goToProgress })).toBeNull();
  });

  it('dar y retirar un permiso lo guarda', async () => {
    const user = userEvent.setup();
    app = await renderApp(`${SCREENS.settings.path}#privacidad`);
    const { api, user: student } = app;
    const name = consentTexts.purposes.product_analytics[0];
    const box = await screen.findByRole('switch', { name }, WAIT);
    // Nace deshabilitada mientras se leen los permisos de la base
    await waitFor(() => {
      expect(box).toBeEnabled();
    }, WAIT);
    const before = (await currentConsents(api, student.id)).product_analytics;
    await user.click(box);
    expect(await screen.findByText(t.settings.privacy.consentSaved, {}, WAIT)).toBeVisible();
    await waitFor(async () => {
      expect((await currentConsents(api, student.id)).product_analytics).toBe(!before);
    }, WAIT);
    await user.click(screen.getByRole('switch', { name }));
    await waitFor(async () => {
      expect((await currentConsents(api, student.id)).product_analytics).toBe(before);
    }, WAIT);
  });

  it.each([
    ['', 'perfil'],
    ['#perfil', 'perfil'],
    ['#carga', 'perfil'],
    ['#facturas', 'perfil'],
    ['#apariencia', 'apariencia'],
    ['#privacidad', 'privacidad'],
    ['?seccion=privacy', 'privacidad'],
    ['?seccion=appearance', 'apariencia'],
  ] as const)('la dirección con "%s" abre la pestaña %s', async (suffix, tab) => {
    app = await renderApp(`${SCREENS.settings.path}${suffix}`);
    expect(
      await screen.findByRole('tab', { name: settingsTabsText.tabs[tab] }, WAIT),
    ).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(screen.getByRole('tabpanel', { name: settingsTabsText.tabs[tab] })).toBeVisible();
  });

  it('cambiar de pestaña cambia el ancla sin sumar entradas al historial ni quitar el foco', async () => {
    const user = userEvent.setup();
    app = await renderApp(SCREENS.settings.path);
    await user.click(
      await screen.findByRole('tab', { name: settingsTabsText.tabs.privacidad }, WAIT),
    );
    expect(app.router.state.location.hash).toBe('#privacidad');
    expect(app.router.state.historyAction).toBe('REPLACE');
    expect(
      await screen.findByRole('region', { name: t.settings.privacy.consentsTitle }, WAIT),
    ).toBeVisible();
    await user.keyboard('{ArrowLeft}');
    expect(app.router.state.location.hash).toBe('#apariencia');
    expect(screen.getByRole('tab', { name: settingsTabsText.tabs.apariencia })).toHaveFocus();
  });
});
