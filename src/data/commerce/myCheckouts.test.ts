import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { loadMyCheckouts } from './myCheckouts';

const cloudWith = (reply: { data?: unknown; error?: unknown }) =>
  ({
    rpc: vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null }),
  }) as unknown as SupabaseClient;

describe('loadMyCheckouts', () => {
  it('traduce los renglones y convierte los montos a número', async () => {
    const result = await loadMyCheckouts(
      cloudWith({
        data: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            status: 'paid',
            method: 'card',
            charged_total_mxn: '10.50',
            discount_total_mxn: 2,
            item_count: 2,
            created_at: '2027-01-10T12:00:00Z',
            paid_at: '2027-01-10T12:05:00Z',
          },
        ],
      }),
    );
    expect(result).toMatchObject({ ok: true, checkouts: [{ chargedMxn: 10.5, itemCount: 2 }] });
  });

  it('si la función no existe todavía es un fallo y no lanza', async () => {
    expect(await loadMyCheckouts(cloudWith({ error: { code: '42883' } }))).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});
