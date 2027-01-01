// @vitest-environment jsdom
// Descargar mis datos, en Privacidad. Mientras prepara el archivo lo dice y no deja pedirlo dos veces. Si falla lo
// dice y deja reintentar, y la dirección del archivo se suelta un momento después del clic y no en el mismo instante
import 'fake-indexeddb/auto';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { SCREENS } from '@/app/screens';
import { renderApp, resetApp, type RenderedApp } from '@/app/testing/renderApp';
import type * as ExportData from '@/data/usecases/exportData';
import { t } from '@/i18n/es-MX';

vi.setConfig({ testTimeout: 30_000 });

const control = vi.hoisted(() => ({
  failures: 0,
  calls: 0,
  gate: null as Promise<void> | null,
}));
vi.mock('@/data/usecases/exportData', async (original) => {
  const actual = await original<typeof ExportData>();
  return {
    ...actual,
    exportUserData: async (...args: Parameters<typeof actual.exportUserData>) => {
      control.calls += 1;
      if (control.gate) await control.gate;
      if (control.failures > 0) {
        control.failures -= 1;
        throw new Error('sin base');
      }
      return actual.exportUserData(...args);
    },
  };
});

const WAIT = { timeout: 15_000 };
let app: RenderedApp | undefined;
let blobs: Blob[] = [];
let revoked: string[] = [];
let clicks: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  blobs = [];
  revoked = [];
  control.failures = 0;
  control.calls = 0;
  control.gate = null;
  URL.createObjectURL = vi.fn((blob: Blob) => {
    blobs.push(blob);
    return 'blob:prueba';
  });
  URL.revokeObjectURL = vi.fn((url: string) => {
    revoked.push(url);
  });
  clicks = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  cleanup();
  useCloud.setState({ state: { status: 'off' } });
  await resetApp(app?.api);
  app = undefined;
});

async function openExport() {
  app = await renderApp(`${SCREENS.settings.path}#privacidad`);
  return screen.findByRole('region', { name: t.settings.exportTitle }, WAIT);
}

describe('Descargar mis datos', () => {
  it('baja el archivo y suelta su dirección un momento después del clic, no en el mismo instante', async () => {
    const section = await openExport();
    await userEvent.click(within(section).getByRole('button', { name: t.settings.export }));
    await waitFor(() => {
      expect(clicks).toHaveBeenCalledTimes(1);
    }, WAIT);
    expect(blobs).toHaveLength(1);
    // En el instante del clic la dirección sigue viva
    expect(revoked).toEqual([]);
    await waitFor(
      () => {
        expect(revoked).toEqual(['blob:prueba']);
      },
      { timeout: 5_000 },
    );
    expect(within(section).queryByRole('alert')).toBeNull();
    expect(within(section).getByRole('button', { name: t.settings.export })).toBeEnabled();
  });

  it('mientras prepara el archivo lo dice y no deja pedirlo otra vez', async () => {
    let open: () => void = () => undefined;
    control.gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const section = await openExport();
    await userEvent.click(within(section).getByRole('button', { name: t.settings.export }));
    const busy = await within(section).findByRole('button', { name: t.settings.exporting });
    expect(busy).toBeDisabled();
    await userEvent.click(busy);
    expect(control.calls).toBe(1);
    open();
    await waitFor(() => {
      expect(clicks).toHaveBeenCalledTimes(1);
    }, WAIT);
    expect(await within(section).findByRole('button', { name: t.settings.export })).toBeEnabled();
  });

  it('con la sesión todavía en revisión espera a que termine, para no dejar fuera lo de la nube', async () => {
    const section = await openExport();
    act(() => {
      useCloud.setState({ state: { status: 'checking' } });
    });
    await userEvent.click(within(section).getByRole('button', { name: t.settings.export }));
    expect(
      await within(section).findByRole('button', { name: t.settings.exporting }),
    ).toBeVisible();
    expect(control.calls).toBe(0);
    act(() => {
      useCloud.setState({
        state: {
          status: 'linked',
          identity: { authId: 'a', email: 'ana@x.mx', role: 'student', alias: null },
        },
      });
    });
    await waitFor(() => {
      expect(clicks).toHaveBeenCalledTimes(1);
    }, WAIT);
    // La cuenta ya está conectada, así que el archivo habla de lo de sus cursos
    const file = JSON.parse((await blobs[0]?.text()) ?? '{}') as { courseCloud: unknown };
    expect(file.courseCloud).not.toBeNull();
  });

  it('si falla lo dice, no baja nada, y reintentar sí baja el archivo', async () => {
    control.failures = 1;
    const section = await openExport();
    await userEvent.click(within(section).getByRole('button', { name: t.settings.export }));
    expect(await within(section).findByRole('alert')).toHaveTextContent(t.settings.exportFailed);
    expect(clicks).not.toHaveBeenCalled();
    expect(blobs).toEqual([]);
    await userEvent.click(within(section).getByRole('button', { name: t.settings.exportRetry }));
    await waitFor(() => {
      expect(clicks).toHaveBeenCalledTimes(1);
    }, WAIT);
    expect(within(section).queryByRole('alert')).toBeNull();
    expect(within(section).getByRole('button', { name: t.settings.export })).toBeEnabled();
  });
});
