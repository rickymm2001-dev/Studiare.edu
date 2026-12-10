// @vitest-environment jsdom
// Recuperar la contraseña con tres equipos (A1). La sesión de recuperación no reclama el dispositivo mientras
// se elige la contraseña, para que el rechazo por tener ya dos equipos no saque al alumno antes de guardarla.
// Al terminar, la revisión normal sí aplica el tope.
import 'fake-indexeddb/auto';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import { forgetDeviceClaim } from '@/data/cloud/device';
import {
  beginPasswordRecovery,
  endPasswordRecovery,
  hasRecoveryLink,
  isPasswordRecoveryActive,
  noteRecoveryLinkInUrl,
} from '@/data/cloud/recovery';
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
  endPasswordRecovery();
  cleanup();
  holder.cloud = null;
  localStorage.clear();
  forgetDeviceClaim();
  useCloud.setState({ state: { status: 'off' } });
});

describe('CloudBridge durante la recuperación de la contraseña', () => {
  it('no reclama ni cierra la sesión mientras dura, y al terminar aplica el tope de dos equipos', async () => {
    const fake = makeFakeCloud();
    fake.acceptances = [PRIVACY_NOTICE_VERSION];
    // El servidor ya tiene dos equipos y rechazaría un tercero
    fake.rpcReplies.claim_device = { error: { code: 'DV002', message: 'dos dispositivos' } };
    holder.cloud = fake.cloud;
    beginPasswordRecovery();
    render(
      <DataProvider kind="real">
        <CloudBridge />
      </DataProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(fake.rpcCalls).not.toContain('claim_device');
    expect(fake.signOuts).toHaveLength(0);
    // Queda sin sesión de la app, pero sin el aviso de que la sacaron
    expect(useCloud.getState().state).not.toHaveProperty('reason');

    // La contraseña ya se guardó. La pantalla quita la marca y pide revisar de nuevo
    endPasswordRecovery();
    await waitFor(() => {
      expect(useAccess.getState().recheck).not.toBeNull();
    });
    useAccess.getState().recheck?.();
    await waitFor(() => {
      expect(useCloud.getState().state).toMatchObject({
        status: 'signed-out',
        reason: 'device_full',
      });
    });
    expect(fake.rpcCalls).toContain('claim_device');
  });
});

describe('CloudBridge con el enlace de recuperación del correo', () => {
  const link = 'https://studiare.com.mx/#access_token=tok-del-enlace&type=recovery';

  async function mount(options?: Parameters<typeof makeFakeCloud>[0]) {
    const fake = makeFakeCloud(options);
    holder.cloud = fake.cloud;
    render(
      <DataProvider kind="real">
        <CloudBridge />
      </DataProvider>,
    );
    await waitFor(() => {
      expect(useAccess.getState().recheck).not.toBeNull();
    });
    return fake;
  }

  it('sin token pendiente (otra pestaña, migrado) PASSWORD_RECOVERY no marca nada', async () => {
    const fake = await mount({ session: null });
    fake.emit('PASSWORD_RECOVERY', { access_token: 'tok-del-enlace' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(hasRecoveryLink()).toBe(false);
    expect(isPasswordRecoveryActive()).toBe(false);
  });

  it('con token pendiente, PASSWORD_RECOVERY de otro token no marca', async () => {
    noteRecoveryLinkInUrl(link);
    const fake = await mount({ session: null });
    fake.emit('PASSWORD_RECOVERY', { access_token: 'otro-token' });
    fake.emit('PASSWORD_RECOVERY', null);
    expect(hasRecoveryLink()).toBe(false);
  });

  it('con token pendiente, PASSWORD_RECOVERY del mismo token marca verificado', async () => {
    noteRecoveryLinkInUrl(link);
    const fake = await mount({ session: null });
    expect(hasRecoveryLink()).toBe(false);
    fake.emit('PASSWORD_RECOVERY', { access_token: 'tok-del-enlace' });
    expect(hasRecoveryLink()).toBe(true);
  });

  it('con el token pendiente anotado no reclama el equipo ni cierra la sesión', async () => {
    noteRecoveryLinkInUrl(link);
    const fake = makeFakeCloud();
    fake.acceptances = [PRIVACY_NOTICE_VERSION];
    fake.rpcReplies.claim_device = { error: { code: 'DV003', message: 'falta el código' } };
    holder.cloud = fake.cloud;
    render(
      <DataProvider kind="real">
        <CloudBridge />
      </DataProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(fake.rpcCalls).not.toContain('claim_device');
    expect(fake.signOuts).toHaveLength(0);
    expect(useCloud.getState().state).not.toHaveProperty('reason');
  });

  it('cerrar la sesión termina la recuperación', async () => {
    noteRecoveryLinkInUrl(link);
    const fake = await mount({ session: null });
    fake.emit('PASSWORD_RECOVERY', { access_token: 'tok-del-enlace' });
    expect(hasRecoveryLink()).toBe(true);
    fake.emit('SIGNED_OUT');
    expect(hasRecoveryLink()).toBe(false);
  });
});
