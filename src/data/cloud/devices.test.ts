import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { listMyDevices, readDeviceStatus, releaseMyDevice } from './devices';

/** Un select encadenado que termina en order y responde lo que se pida */
function selectStub(reply: unknown): Pick<SupabaseClient, 'from'> {
  const chain = {
    select: () => chain,
    is: () => chain,
    order: () => Promise.resolve(reply),
  };
  return { from: () => chain } as unknown as Pick<SupabaseClient, 'from'>;
}
const rpcStub = (reply: unknown) =>
  ({ rpc: vi.fn().mockResolvedValue(reply) }) as unknown as Pick<SupabaseClient, 'rpc'>;

describe('listMyDevices', () => {
  it('lee las filas y las pasa a milisegundos', async () => {
    const result = await listMyDevices(
      selectStub({
        data: [
          {
            device_id: 'd1',
            label: 'Chrome en Windows',
            created_at: '2026-12-01T10:00:00Z',
            last_seen_at: '2026-12-02T10:00:00Z',
          },
        ],
        error: null,
      }),
    );
    expect(result).toEqual({
      ok: true,
      devices: [
        {
          deviceId: 'd1',
          label: 'Chrome en Windows',
          createdAt: Date.parse('2026-12-01T10:00:00Z'),
          lastSeenAt: Date.parse('2026-12-02T10:00:00Z'),
        },
      ],
    });
  });
  it('falla sin lanzar con un error o una forma inesperada', async () => {
    await expect(
      listMyDevices(selectStub({ data: null, error: { code: '42501' } })),
    ).resolves.toEqual({
      ok: false,
    });
    await expect(listMyDevices(selectStub({ data: [{ nope: 1 }], error: null }))).resolves.toEqual({
      ok: false,
    });
  });
});

describe('releaseMyDevice', () => {
  it('devuelve lo que contesta el servidor', async () => {
    await expect(releaseMyDevice(rpcStub({ data: true, error: null }), 'd1')).resolves.toEqual({
      ok: true,
      released: true,
    });
    await expect(releaseMyDevice(rpcStub({ data: false, error: null }), 'd1')).resolves.toEqual({
      ok: true,
      released: false,
    });
    await expect(
      releaseMyDevice(rpcStub({ data: null, error: { code: 'x' } }), 'd1'),
    ).resolves.toEqual({
      ok: false,
    });
  });
});

describe('readDeviceStatus', () => {
  it('solo acepta los cuatro estados', async () => {
    for (const status of ['registered', 'ok_new', 'needs_code', 'full'] as const) {
      await expect(readDeviceStatus(rpcStub({ data: status, error: null }), 'd1')).resolves.toBe(
        status,
      );
    }
    await expect(
      readDeviceStatus(rpcStub({ data: 'otro', error: null }), 'd1'),
    ).resolves.toBeNull();
    await expect(
      readDeviceStatus(rpcStub({ data: null, error: { code: 'x' } }), 'd1'),
    ).resolves.toBeNull();
  });
});
