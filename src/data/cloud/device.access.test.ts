// @vitest-environment jsdom
// El rechazo de claim_device que sigue vivo (A1). DV003, es un dispositivo nuevo y falta el código del correo.
// DV002, el tope de dos dispositivos, ya no existe en el servidor (20261231000001) y se trata como un fallo
// cualquiera. El límite de cambios (DV001) lo cubre device.test.ts
import { beforeEach, describe, expect, it } from 'vitest';
import { makeFakeCloud } from '../testing/fakeCloud';
import {
  claimDevice,
  DEVICE_VERIFY_ERROR_CODE,
  forgetDeviceClaim,
  hasClaimedDevice,
  reconcileDevice,
} from './device';

const AUTH_ID = '6f1c0f1e-6b4a-4d2a-9d55-6f2f3f6a1b10';

beforeEach(() => {
  localStorage.clear();
  forgetDeviceClaim();
});

describe('claim_device con el código del correo', () => {
  it('DV003 pide el código y no reporta nada', async () => {
    const fake = makeFakeCloud();
    fake.rpcReplies.claim_device = {
      error: { code: DEVICE_VERIFY_ERROR_CODE, message: 'hace falta el código' },
    };
    await expect(claimDevice(fake.cloud, 'nuevo', 'Chrome')).resolves.toEqual({
      ok: false,
      reason: 'verify',
    });
    expect(fake.rejections).toHaveLength(0);
  });

  it('DV002, que el servidor ya no lanza, es un fallo cualquiera y no deja aviso', async () => {
    const fake = makeFakeCloud();
    fake.rpcReplies.claim_device = { error: { code: 'DV002', message: 'dos dispositivos' } };
    await expect(claimDevice(fake.cloud, 'tercero', 'Safari')).resolves.toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(fake.rejections).toHaveLength(0);
  });

  it('un error cualquiera sigue siendo failed', async () => {
    const fake = makeFakeCloud();
    fake.rpcReplies.claim_device = { error: { code: '57014', message: 'tiempo agotado' } };
    await expect(claimDevice(fake.cloud, 'x', 'Chrome')).resolves.toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('reconcileDevice entrega verify como estado y no deja la marca de reclamo', async () => {
    const fake = makeFakeCloud();
    fake.rpcReplies.claim_device = { error: { code: DEVICE_VERIFY_ERROR_CODE, message: 'x' } };
    const outcome = await reconcileDevice(fake.cloud, AUTH_ID);
    expect(outcome.status).toBe('verify');
    expect(hasClaimedDevice(AUTH_ID)).toBe(false);
  });
});
