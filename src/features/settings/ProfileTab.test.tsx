// @vitest-environment jsdom
// Pestaña Perfil de Configuración en pregrado. Editar perfil va en un cajón que pregunta antes de perder cambios, Carga
// diaria solo se lee y manda a Ajustes del repaso, y las tarjetas de acceso y facturas salen con la cuenta conectada
import 'fake-indexeddb/auto';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { t } from '@/i18n/es-MX';
import { invoicesText } from '@/i18n/invoices';
import { accessLaneText } from '@/i18n/lanes/access';
import { settingsTabsText } from '@/i18n/lanes/settingsTabs';
import { tourTexts } from '@/i18n/tour';
import { reviewSettingsPath } from '../review/settings/panelParam';

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };
let app: RenderedApp | undefined;

afterEach(async () => {
  cleanup();
  useCloud.setState({ state: { status: 'off' } });
  await resetApp(app?.api);
  app = undefined;
});

const text = t.settingsPage.profile;

async function openEdit() {
  const user = userEvent.setup();
  app = await renderApp(SCREENS.settings.path);
  await user.click(await screen.findByRole('button', { name: text.edit }, WAIT));
  const drawer = await screen.findByRole('dialog', { name: text.edit });
  return { user, drawer, alias: within(drawer).getByLabelText(t.onboarding.alias) };
}

describe.runIf(isPregradoBuild())('pestaña Perfil', () => {
  it('guarda el alias desde el cajón, lo dice y regresa el foco a Editar perfil', async () => {
    const { user, drawer, alias } = await openEdit();
    expect(alias).toHaveFocus();
    await user.clear(alias);
    await user.type(alias, 'Anita');
    await user.click(within(drawer).getByRole('button', { name: text.save }));
    expect(await screen.findByText(text.saved, {}, WAIT)).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: text.edit })).toHaveFocus();
    const card = within(screen.getByRole('region', { name: text.title }));
    expect(await card.findByText('Anita', {}, WAIT)).toBeVisible();
  });

  it('un alias vacío se marca en su campo y no cierra el cajón', async () => {
    const { user, drawer, alias } = await openEdit();
    await user.clear(alias);
    await user.click(within(drawer).getByRole('button', { name: text.save }));
    expect(within(drawer).getByText(t.onboarding.aliasError)).toBeVisible();
    expect(drawer).toBeVisible();
  });

  it('cerrar con cambios pregunta. Quedarse conserva lo escrito y salir lo descarta', async () => {
    const { user, drawer, alias } = await openEdit();
    const unsaved = t.settingsPage.unsaved;
    await user.type(alias, ' dos');
    const written = (alias as HTMLInputElement).value;
    await user.click(
      within(drawer).getByRole('button', { name: settingsTabsText.profile.closeEdit }),
    );
    let alert = await screen.findByRole('alertdialog', { name: unsaved.title });
    await user.click(within(alert).getByRole('button', { name: unsaved.stay }));
    expect(alias).toHaveValue(written);
    await user.keyboard('{Escape}');
    alert = await screen.findByRole('alertdialog', { name: unsaved.title });
    await user.click(within(alert).getByRole('button', { name: unsaved.leave }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.queryByText(written)).toBeNull();
  });

  it('sin cambios se cierra sin preguntar', async () => {
    const { user } = await openEdit();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('irse a otra pestaña con cambios, como con el botón de atrás, también pregunta', async () => {
    const { alias, user } = await openEdit();
    await user.type(alias, ' dos');
    act(() => {
      void app?.router.navigate(`${SCREENS.settings.path}#privacidad`);
    });
    expect(
      await screen.findByRole('alertdialog', { name: t.settingsPage.unsaved.title }),
    ).toBeVisible();
    expect(app?.router.state.location.hash).toBe('');
  });

  it('los datos van de dos en dos y solo el correo y la zona horaria ocupan todo lo ancho en el teléfono', async () => {
    app = await renderApp(SCREENS.settings.path);
    const card = await screen.findByRole('region', { name: text.title }, WAIT);
    const terms = within(card).getAllByRole('term');
    const wide = terms
      .filter((term) => term.parentElement?.classList.contains('max-sm:col-span-2'))
      .map((term) => term.textContent);
    expect(wide).toEqual([t.account.email, t.settings.timeZone]);
    expect(terms.at(-1)).toHaveTextContent(t.settings.timeZone);
    // La zona se lee con nombre y no con su clave
    expect(terms.at(-1)?.nextElementSibling).toHaveTextContent('Mérida, hora del centro');
    expect(within(card).getByRole('button', { name: text.edit })).toHaveClass('max-lg:min-h-touch');
  });

  it('Carga diaria dice los límites y manda a Ajustes del repaso', async () => {
    app = await renderApp(SCREENS.settings.path);
    const card = await screen.findByRole('region', { name: t.dailyLoad.title }, WAIT);
    expect(card).toHaveAttribute('id', 'carga');
    expect(
      within(card).getByRole('link', { name: t.settingsPage.reviewSettings.change }),
    ).toHaveAttribute('href', reviewSettingsPath());
  });

  it('el acceso y las facturas solo salen con la cuenta de la nube conectada', async () => {
    app = await renderApp(SCREENS.settings.path);
    await screen.findByRole('region', { name: text.title }, WAIT);
    const invoices = { name: invoicesText.student.title };
    expect(screen.queryByRole('region', invoices)).toBeNull();
    expect(screen.queryByText(accessLaneText.settings.title)).toBeNull();
    act(() => {
      useCloud.setState({
        state: {
          status: 'linked',
          identity: { authId: 'a', email: 'ana@x.mx', role: 'student', provider: 'email' },
        } as unknown as ReturnType<typeof useCloud.getState>['state'],
      });
    });
    expect(await screen.findByRole('region', invoices, WAIT)).toHaveAttribute('id', 'facturas');
    expect(
      screen.getByRole('link', { name: accessLaneText.settings.changePassword }),
    ).toHaveAttribute('href', accessLaneText.paths.changePassword);
    // Tu sesión no repite el correo ni el recorrido, que ya están en Tus datos, en Ayuda y en el menú
    const own = within(screen.getByRole('region', { name: t.settingsPage.session.title }));
    expect(own.getByRole('button', { name: t.cloud.sync.syncNow })).toBeVisible();
    expect(own.getByRole('button', { name: t.session.signOut })).toBeVisible();
    expect(own.queryByText(/ana@x\.mx/)).toBeNull();
    expect(own.queryByText(t.cloud.sync.scope)).toBeNull();
    expect(own.queryByRole('button', { name: tourTexts.settings.button })).toBeNull();
  });
});
