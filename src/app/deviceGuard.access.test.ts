// @vitest-environment jsdom
// El vigilante del dispositivo con los rechazos de A1. Un equipo lleno o que necesita código sale de la
// sesión con su aviso y deja de vigilar
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEVICE_FULL_ERROR_CODE,
  DEVICE_VERIFY_ERROR_CODE,
  forgetDeviceClaim,
} from '@/data/cloud/device';
import { makeFakeCloud } from '@/data/testing/fakeCloud';
import { startDeviceGuard, type DeviceGuard } from './deviceGuard';

const AUTH_ID = '6f1c0f1e-6b4a-4d2a-9d55-6f2f3f6a1b10';
const guards: DeviceGuard[] = [];

function start(code: string) {
  const fake = makeFakeCloud();
  fake.rpcReplies.claim_device = { error: { code, message: 'x' } };
  const callbacks = {
    onOtherDevice: vi.fn(),
    onDeviceLimit: vi.fn(),
    onDeviceFull: vi.fn(),
    onDeviceVerify: vi.fn(),
  };
  const guard = startDeviceGuard({ cloud: fake.cloud, authId: AUTH_ID, ...callbacks });
  guards.push(guard);
  return { guard, ...callbacks };
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  forgetDeviceClaim();
});
afterEach(() => {
  guards.splice(0).forEach((guard) => {
    guard.stop();
  });
  vi.useRealTimers();
});

describe('vigilante con rechazos de A1', () => {
  it('DV002 avisa que el equipo no cabe y no avisa de otro dispositivo', async () => {
    const { guard, onDeviceFull, onDeviceVerify, onOtherDevice } = start(DEVICE_FULL_ERROR_CODE);
    await expect(guard.first).resolves.toEqual({ status: 'full' });
    expect(onDeviceFull).toHaveBeenCalledTimes(1);
    expect(onDeviceVerify).not.toHaveBeenCalled();
    expect(onOtherDevice).not.toHaveBeenCalled();
  });

  it('DV003 pide el código del correo', async () => {
    const { guard, onDeviceFull, onDeviceVerify } = start(DEVICE_VERIFY_ERROR_CODE);
    await expect(guard.first).resolves.toEqual({ status: 'verify' });
    expect(onDeviceVerify).toHaveBeenCalledTimes(1);
    expect(onDeviceFull).not.toHaveBeenCalled();
  });
});
