// Mis créditos (E3). La lectura valida la respuesta de my_credits y nunca lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { fetchMyCredits, MY_CREDITS_MAX } from './myCredits';

const cloudWith = (reply: unknown) => {
  const rpc = vi.fn(() => Promise.resolve(reply));
  return { cloud: { rpc } as unknown as Pick<SupabaseClient, 'rpc'>, rpc };
};

const data = {
  enabled: true,
  rules: { percent: 10, available_after_days: 7, expires_months: 12, max_share_percent: 50 },
  summary: {
    available_mxn: '80.00',
    pending_mxn: 33.33,
    next_expiry_on: '2028-01-20',
    next_expiry_mxn: '80.00',
  },
  total: 1,
  rows: [
    {
      kind: 'earn',
      amount_mxn: '100.00',
      status: 'available',
      created_on: '2027-01-13',
      available_on: '2027-01-20',
      expires_on: '2028-01-20',
    },
  ],
};

describe('fetchMyCredits', () => {
  it('lee el saldo, las reglas y los movimientos', async () => {
    const { cloud, rpc } = cloudWith({ data, error: null });
    expect(await fetchMyCredits(cloud, 25)).toEqual({
      enabled: true,
      // La base de antes no manda with_coupon
      rules: {
        percent: 10,
        availableAfterDays: 7,
        expiresMonths: 12,
        maxSharePercent: 50,
        withCoupon: false,
      },
      availableMxn: 80,
      pendingMxn: 33.33,
      nextExpiry: { on: '2028-01-20', amountMxn: 80 },
      total: 1,
      rows: [
        {
          kind: 'earn',
          amountMxn: 100,
          status: 'available',
          createdOn: '2027-01-13',
          availableOn: '2027-01-20',
          expiresOn: '2028-01-20',
        },
      ],
    });
    expect(rpc).toHaveBeenCalledWith('my_credits', { p_limit: 25, p_offset: 0 });
    const current = cloudWith({
      data: { ...data, rules: { ...data.rules, with_coupon: true } },
      error: null,
    });
    expect(await fetchMyCredits(current.cloud, 25)).toMatchObject({ rules: { withCoupon: true } });
    await fetchMyCredits(cloud, 9000);
    expect(rpc).toHaveBeenLastCalledWith('my_credits', { p_limit: MY_CREDITS_MAX, p_offset: 0 });
  });

  it('apagados en el servidor, o en una base sin la función, no hay nada que mostrar', async () => {
    const off = cloudWith({ data: { enabled: false }, error: null });
    expect(await fetchMyCredits(off.cloud, 25)).toEqual({ enabled: false });
    const missing = cloudWith({ data: null, error: { code: 'PGRST202' } });
    expect(await fetchMyCredits(missing.cloud, 25)).toEqual({ enabled: false });
  });

  it('un error, una forma rara o una red caída dan null', async () => {
    const denied = cloudWith({ data: null, error: { code: '42501' } });
    expect(await fetchMyCredits(denied.cloud, 25)).toBeNull();
    const odd = cloudWith({ data: { enabled: true }, error: null });
    expect(await fetchMyCredits(odd.cloud, 25)).toBeNull();
    const down = {
      rpc: () => Promise.reject(new Error('sin red')),
    } as unknown as Pick<SupabaseClient, 'rpc'>;
    expect(await fetchMyCredits(down, 25)).toBeNull();
  });
});
