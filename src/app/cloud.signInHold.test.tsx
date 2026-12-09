// @vitest-environment jsdom
// Entrar con contraseña en un equipo nuevo (A1). Mientras la pantalla pregunta al servidor si el equipo es nuevo,
// el puente de la nube no une la cuenta ni reclama el dispositivo con la sesión de la contraseña. Antes lo hacía
// a la vez, la app se tapaba un momento y el paso del código se perdía.
import 'fake-indexeddb/auto';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import { forgetDeviceClaim } from '@/data/cloud/device';
import { beginSignInCheck, endSignInCheck } from '@/data/cloud/signInHold';
import { DataProvider } from '@/data/DataProvider';
import { makeFakeCloud } from '@/data/testing/fakeCloud';
import { useAccess } from './accessState';
import { CloudBridge } from './cloud';
import { useCloud } from './cloudState';
import { DEFAULT_PREFERENCES, usePreferences } from './preferences';

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

beforeEach(() => {
  localStorage.clear();
  forgetDeviceClaim();
  usePreferences.setState(DEFAULT_PREFERENCES);
  useCloud.setState({ state: { status: 'checking' } });
});
afterEach(() => {
  endSignInCheck();
  cleanup();
  holder.cloud = null;
  localStorage.clear();
  forgetDeviceClaim();
  useCloud.setState({ state: { status: 'off' } });
});

describe('CloudBridge mientras Entrar revisa si el equipo es nuevo', () => {
  it('no une la cuenta ni reclama el dispositivo hasta que la pantalla termina', async () => {
    const fake = makeFakeCloud();
    fake.acceptances = [PRIVACY_NOTICE_VERSION];
    holder.cloud = fake.cloud;
    beginSignInCheck();
    render(
      <DataProvider kind="real">
        <CloudBridge />
      </DataProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(fake.rpcCalls).not.toContain('claim_device');
    expect(useCloud.getState().state.status).not.toBe('linked');
    expect(usePreferences.getState().sessionUserId).toBeNull();

    // El servidor dijo que el equipo entra. La pantalla quita la marca y pide revisar de nuevo
    endSignInCheck();
    await waitFor(() => {
      expect(useAccess.getState().recheck).not.toBeNull();
    });
    useAccess.getState().recheck?.();
    await waitFor(() => {
      expect(useCloud.getState().state.status).toBe('linked');
    });
    expect(fake.rpcCalls).toContain('claim_device');
  });
});
