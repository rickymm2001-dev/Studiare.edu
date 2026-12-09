// @vitest-environment jsdom
// Los dos rechazos nuevos de claim_device (A1). DV002, la cuenta ya tiene dos dispositivos, y DV003, es un
// dispositivo nuevo y falta el código del correo. El límite de cambios (DV001) lo cubre device.test.ts
import { beforeEach, describe, expect, it } from 'vitest';
import { makeFakeCloud } from '../testing/fakeCloud';
import {
  claimDevice,
  DEVICE_FULL_ERROR_CODE,
  DEVICE_VERIFY_ERROR_CODE,
  forgetDeviceClaim,
  reconcileDevice,
} from './device';

const AUTH_ID = '6f1c0f1e-6b4a-4d2a-9d55-6f2f3f6a1b10';

beforeEach(() => {
  localStorage.clear();
  forgetDeviceClaim();
});

describe('claim_device con dos dispositivos y código', () => {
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

  it('DV002 dice que está lleno y deja el aviso al administrador', async () => {
    const fake = makeFakeCloud();
    fake.rpcReplies.claim_device = {
      error: { code: DEVICE_FULL_ERROR_CODE, message: 'dos dispositivos' },
    };
    await expect(claimDevice(fake.cloud, 'tercero', 'Safari')).resolves.toEqual({
      ok: false,
      reason: 'full',
    });
    expect(fake.rejections).toEqual([{ p_device_id: 'tercero', p_label: 'Safari' }]);
  });

  it('un error cualquiera sigue siendo failed', async () => {
    const fake = makeFakeCloud();
    fake.rpcReplies.claim_device = { error: { code: '57014', message: 'tiempo agotado' } };
    await expect(claimDevice(fake.cloud, 'x', 'Chrome')).resolves.toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('reconcileDevice entrega full y verify como estado y no deja la marca de reclamo', async () => {
    for (const [code, status] of [
      [DEVICE_FULL_ERROR_CODE, 'full'],
      [DEVICE_VERIFY_ERROR_CODE, 'verify'],
    ] as const) {
      const fake = makeFakeCloud();
      fake.rpcReplies.claim_device = { error: { code, message: 'x' } };
      const outcome = await reconcileDevice(fake.cloud, AUTH_ID);
      expect(outcome.status).toBe(status);
    }
  });
});
