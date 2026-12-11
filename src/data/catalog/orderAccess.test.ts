import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { accessOfOrder, loadMyOrderAccess } from './orderAccess';

const U = (n: number) => {
  const d = n.toString(16);
  return `${d.repeat(8)}-${d.repeat(4)}-4${d.repeat(3)}-8${d.repeat(3)}-${d.repeat(12)}`;
};

const cloudWith = (result: { data?: unknown; error?: unknown } | Error) => {
  const rpc = vi.fn(() =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
  );
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
};

const row = (over: Record<string, unknown> = {}) => ({
  order_id: U(1),
  starts_at: '2027-01-10T12:00:00+00:00',
  ends_at: '2028-01-10T12:00:00+00:00',
  active: true,
  ...over,
});

describe('loadMyOrderAccess', () => {
  it('llama a my_order_access y pasa a camelCase', async () => {
    const { cloud, rpc } = cloudWith({
      data: [row(), row({ order_id: U(2), active: false })],
      error: null,
    });
    const result = await loadMyOrderAccess(cloud);
    expect(rpc).toHaveBeenCalledWith('my_order_access');
    if (!result.ok) throw new Error('debía salir bien');
    expect(result.access).toEqual([
      {
        orderId: U(1),
        startsAt: '2027-01-10T12:00:00+00:00',
        endsAt: '2028-01-10T12:00:00+00:00',
        active: true,
      },
      {
        orderId: U(2),
        startsAt: '2027-01-10T12:00:00+00:00',
        endsAt: '2028-01-10T12:00:00+00:00',
        active: false,
      },
    ]);
    expect(accessOfOrder(result.access, U(2))?.active).toBe(false);
    expect(accessOfOrder(result.access, U(9))).toBeUndefined();
  });

  it('sin datos devuelve una lista vacía', async () => {
    expect(await loadMyOrderAccess(cloudWith({ data: null, error: null }).cloud)).toEqual({
      ok: true,
      access: [],
    });
  });

  it('distingue los errores y rechaza filas con columnas de más o fechas que no son', async () => {
    expect(await loadMyOrderAccess(cloudWith({ error: { code: '28000' } }).cloud)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(await loadMyOrderAccess(cloudWith({ error: { code: '42501' } }).cloud)).toEqual({
      ok: false,
      reason: 'device',
    });
    expect(
      await loadMyOrderAccess(
        cloudWith({ data: [row({ revoke_reason: 'refund' })], error: null }).cloud,
      ),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(
      await loadMyOrderAccess(cloudWith({ data: [row({ ends_at: 'mañana' })], error: null }).cloud),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(await loadMyOrderAccess(cloudWith(new Error('red')).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});
