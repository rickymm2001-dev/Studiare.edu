// @vitest-environment jsdom
// Pestaña Privacidad de pregrado. Borrar va detrás de un renglón, en un cajón que no se cierra mientras se borra
import 'fake-indexeddb/auto';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import { isPregradoBuild } from '@/config/audience';
import { t } from '@/i18n/es-MX';
import { settingsTabsText } from '@/i18n/lanes/settingsTabs';
import type * as ExportData from '@/data/usecases/exportData';
import type * as DeleteCards from '../profile/DeleteCards';

vi.setConfig({ testTimeout: 60_000 });
const WAIT = { timeout: 30_000 };
let app: RenderedApp | undefined;

// Borrar de verdad se prueba en DeleteCards.test.tsx. Aquí importa el cajón mientras el borrado sigue en curso
const erase = vi.hoisted(() => ({ busy: undefined as ((busy: boolean) => void) | undefined }));
vi.mock('../profile/DeleteCards', async (original) => {
  const actual = await original<typeof DeleteCards>();
  return {
    ...actual,
    DeleteDataCard: (props: Parameters<typeof actual.DeleteDataCard>[0]) => {
      erase.busy = props.onBusyChange;
      return actual.DeleteDataCard(props);
    },
  };
});

// La descarga completa se prueba en DataSection.test.tsx. Aquí, que el botón del cajón es la misma y dice si falla
const exporting = vi.hoisted(() => ({ calls: 0, fail: false }));
vi.mock('@/data/usecases/exportData', async (original) => {
  const actual = await original<typeof ExportData>();
  return {
    ...actual,
    exportUserData: (...args: Parameters<typeof actual.exportUserData>) => {
      exporting.calls += 1;
      return exporting.fail
        ? Promise.reject(new Error('sin base'))
        : actual.exportUserData(...args);
    },
  };
});

afterEach(async () => {
  cleanup();
  exporting.calls = 0;
  exporting.fail = false;
  erase.busy = undefined;
  useCloud.setState({ state: { status: 'off' } });
  await resetApp(app?.api);
  app = undefined;
});

const text = settingsTabsText.privacy;

async function openErase() {
  const user = userEvent.setup();
  app = await renderApp(`${SCREENS.settings.path}#privacidad`);
  await user.click(await screen.findByRole('button', { name: text.erase }, WAIT));
  return { user, drawer: await screen.findByRole('dialog', { name: text.erase }) };
}

describe.runIf(isPregradoBuild())('pestaña Privacidad', () => {
  it('borrar no está a la vista hasta abrir el cajón, y ahí están las dos formas', async () => {
    app = await renderApp(`${SCREENS.settings.path}#privacidad`);
    expect(await screen.findByRole('region', { name: t.settings.exportTitle }, WAIT)).toBeVisible();
    expect(screen.queryByRole('region', { name: t.settings.deleteTitle })).toBeNull();
    // Eliminar la cuenta solo se ofrece con la cuenta de la nube conectada
    act(() => {
      useCloud.setState({
        state: {
          status: 'linked',
          identity: { authId: 'a', email: 'ana@x.mx', role: 'student', alias: null },
        },
      });
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: text.erase }));
    const drawer = within(await screen.findByRole('dialog', { name: text.erase }));
    expect(drawer.getByRole('region', { name: t.settings.deleteTitle })).toBeVisible();
    expect(drawer.getByRole('region', { name: t.settings.accountDeleteTitle })).toBeVisible();
  });

  it('cerrar el cajón no borra nada y el foco regresa al renglón', async () => {
    const { user, drawer } = await openErase();
    await user.click(within(drawer).getByRole('button', { name: text.closeErase }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.getByRole('button', { name: text.erase })).toHaveFocus();
    expect(await app?.api.repos.users.get(app.user.id)).toBeDefined();
  });

  it('antes de borrar se descargan los datos desde el mismo cajón, y si falla lo dice ahí', async () => {
    exporting.fail = true;
    const { user, drawer } = await openErase();
    const inside = within(drawer);
    expect(inside.getByText(text.exportFirst)).toBeVisible();
    await user.click(inside.getByRole('button', { name: t.settings.export }));
    expect(await inside.findByRole('alert')).toHaveTextContent(t.settings.exportFailed);
    // Un solo aviso, no otro en la tarjeta de atrás
    expect(screen.getAllByRole('alert', { hidden: true })).toHaveLength(1);
    await user.click(inside.getByRole('button', { name: t.settings.exportRetry }));
    expect(exporting.calls).toBe(2);
    // Mientras se borra no se puede pedir la descarga
    act(() => {
      erase.busy?.(true);
    });
    await waitFor(() => {
      expect(inside.getByRole('button', { name: t.settings.exportRetry })).toBeDisabled();
    });
  });

  it('mientras se borra el cajón no se cierra, para que el aviso de una falla no se pierda', async () => {
    const { user, drawer } = await openErase();
    act(() => {
      erase.busy?.(true);
    });
    await user.keyboard('{Escape}');
    expect(drawer).toBeVisible();
    act(() => {
      erase.busy?.(false);
    });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
