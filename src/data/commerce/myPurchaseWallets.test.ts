import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { loadMyPurchaseWallets } from './myPurchaseWallets';

const rpcWith = (reply: { data?: unknown; error?: unknown } | 'throws') =>
  reply === 'throws'
    ? vi.fn().mockRejectedValue(new Error('sin red'))
    : vi.fn().mockResolvedValue({ data: reply.data ?? null, error: reply.error ?? null });
const cloudWith = (reply: { data?: unknown; error?: unknown } | 'throws', rpc = rpcWith(reply)) =>
  ({ rpc }) as unknown as SupabaseClient;

const CART = '11111111-1111-4111-8111-111111111111';
const ORDER = '22222222-2222-4222-8222-222222222222';

describe('loadMyPurchaseWallets', () => {
  it('devuelve la billetera de cada compra por su id', async () => {
    const rpc = rpcWith({
      data: [
        { id: CART, wallet: 'apple_pay' },
        { id: ORDER, wallet: 'google_pay' },
      ],
    });
    const result = await loadMyPurchaseWallets(cloudWith('throws', rpc));
    expect(rpc).toHaveBeenCalledWith('my_purchase_wallets');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.wallets.get(CART)).toBe('apple_pay');
    expect(result.wallets.get(ORDER)).toBe('google_pay');
  });

  it('sin compras con billetera es una lista vacía', async () => {
    const result = await loadMyPurchaseWallets(cloudWith({ data: [] }));
    expect(result.ok && result.wallets.size).toBe(0);
  });

  it('si la función no existe todavía, contesta algo raro o no hay red, es un fallo y no lanza', async () => {
    expect(await loadMyPurchaseWallets(cloudWith({ error: { code: 'PGRST202' } }))).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(
      await loadMyPurchaseWallets(cloudWith({ data: [{ id: CART, wallet: 'samsung_pay' }] })),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(await loadMyPurchaseWallets(cloudWith('throws'))).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});
