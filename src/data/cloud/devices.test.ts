import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { listMyDevices, readDeviceStatus, releaseMyDevice } from './devices';

const rpcStub = (reply: unknown) =>
  ({ rpc: vi.fn().mockResolvedValue(reply) }) as unknown as Pick<SupabaseClient, 'rpc'>;

describe('listMyDevices', () => {
  it('lee las filas de my_devices, con is_current del servidor, y las pasa a milisegundos', async () => {
    const stub = rpcStub({
      data: [
        {
          id: 7,
          label: 'Chrome en Windows',
          created_at: '2026-12-01T10:00:00Z',
          last_seen_at: '2026-12-02T10:00:00Z',
          is_current: true,
        },
      ],
      error: null,
    });
    const result = await listMyDevices(stub, 'mi-id');
    expect(stub.rpc).toHaveBeenCalledWith('my_devices', { p_device_id: 'mi-id' });
    expect(result).toEqual({
      ok: true,
      devices: [
        {
          id: 7,
          label: 'Chrome en Windows',
          isCurrent: true,
          createdAt: Date.parse('2026-12-01T10:00:00Z'),
          lastSeenAt: Date.parse('2026-12-02T10:00:00Z'),
        },
      ],
    });
  });
  it('no deja pasar un device_id aunque el servidor lo mandara', async () => {
    const result = await listMyDevices(
      rpcStub({
        data: [
          {
            id: 1,
            label: '',
            created_at: '2026-12-01T10:00:00Z',
            last_seen_at: '2026-12-01T10:00:00Z',
            is_current: false,
            device_id: 'secreto',
          },
        ],
        error: null,
      }),
      'x',
    );
    expect(JSON.stringify(result)).not.toContain('secreto');
  });
  it('falla sin lanzar con un error o una forma inesperada', async () => {
    await expect(
      listMyDevices(rpcStub({ data: null, error: { code: '42501' } }), 'x'),
    ).resolves.toEqual({ ok: false });
    await expect(
      listMyDevices(rpcStub({ data: [{ nope: 1 }], error: null }), 'x'),
    ).resolves.toEqual({ ok: false });
  });
});

describe('releaseMyDevice', () => {
  it('manda el id de la fila y devuelve lo que contesta el servidor', async () => {
    const stub = rpcStub({ data: true, error: null });
    await expect(releaseMyDevice(stub, 7)).resolves.toEqual({ ok: true, released: true });
    expect(stub.rpc).toHaveBeenCalledWith('release_my_device', { p_id: 7 });
    await expect(releaseMyDevice(rpcStub({ data: false, error: null }), 7)).resolves.toEqual({
      ok: true,
      released: false,
    });
  });
  it('un rechazo del servidor es ok false', async () => {
    await expect(
      releaseMyDevice(rpcStub({ data: null, error: { code: '42501' } }), 7),
    ).resolves.toEqual({ ok: false });
  });
});

describe('readDeviceStatus', () => {
  it('solo acepta los tres estados que el servidor aún puede dar', async () => {
    for (const status of ['registered', 'ok_new', 'needs_code'] as const) {
      await expect(readDeviceStatus(rpcStub({ data: status, error: null }), 'd1')).resolves.toBe(
        status,
      );
    }
    await expect(
      readDeviceStatus(rpcStub({ data: 'otro', error: null }), 'd1'),
    ).resolves.toBeNull();
    // full ya no existe desde 20261231000001 y un servidor viejo que lo diera no frena la entrada
    await expect(
      readDeviceStatus(rpcStub({ data: 'full', error: null }), 'd1'),
    ).resolves.toBeNull();
    await expect(
      readDeviceStatus(rpcStub({ data: null, error: { code: 'x' } }), 'd1'),
    ).resolves.toBeNull();
  });
});
