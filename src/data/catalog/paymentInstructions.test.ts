import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  instructionsOfOrder,
  loadMyPaymentInstructions,
  StripeHostedUrlSchema,
} from './paymentInstructions';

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
  kind: 'oxxo',
  hosted_url: 'https://payments.stripe.com/oxxo/voucher/test_abc',
  expires_at: '2027-02-05T05:59:59+00:00',
  ...over,
});

describe('loadMyPaymentInstructions', () => {
  it('llama a my_payment_instructions y pasa a camelCase', async () => {
    const { cloud, rpc } = cloudWith({
      data: [row(), row({ order_id: U(2), kind: 'spei', expires_at: null })],
      error: null,
    });
    const result = await loadMyPaymentInstructions(cloud);
    expect(rpc).toHaveBeenCalledWith('my_payment_instructions');
    if (!result.ok) throw new Error('debía salir bien');
    expect(result.instructions).toEqual([
      {
        orderId: U(1),
        kind: 'oxxo',
        url: 'https://payments.stripe.com/oxxo/voucher/test_abc',
        expiresAt: '2027-02-05T05:59:59+00:00',
      },
      {
        orderId: U(2),
        kind: 'spei',
        url: 'https://payments.stripe.com/oxxo/voucher/test_abc',
        expiresAt: null,
      },
    ]);
    expect(instructionsOfOrder(result.instructions, U(2))?.kind).toBe('spei');
    expect(instructionsOfOrder(result.instructions, U(9))).toBeUndefined();
  });

  it('distingue los errores', async () => {
    expect(await loadMyPaymentInstructions(cloudWith({ error: { code: '28000' } }).cloud)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(await loadMyPaymentInstructions(cloudWith({ error: { code: '42501' } }).cloud)).toEqual({
      ok: false,
      reason: 'device',
    });
    expect(await loadMyPaymentInstructions(cloudWith(new Error('red')).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('rechaza un enlace que no es de Stripe por https, un tipo raro o columnas de más', async () => {
    for (const bad of [
      row({ hosted_url: 'http://payments.stripe.com/x' }),
      row({ hosted_url: 'https://stripe.com.malo.example/x' }),
      row({ hosted_url: 'javascript:alert(1)' }),
      row({ kind: 'card' }),
      row({ number: '123456' }),
    ]) {
      expect(
        await loadMyPaymentInstructions(cloudWith({ data: [bad], error: null }).cloud),
      ).toEqual({
        ok: false,
        reason: 'failed',
      });
    }
  });
});

describe('StripeHostedUrlSchema', () => {
  it('acepta stripe.com y sus subdominios por https', () => {
    expect(StripeHostedUrlSchema.safeParse('https://payments.stripe.com/a').success).toBe(true);
    expect(StripeHostedUrlSchema.safeParse('https://stripe.com/a').success).toBe(true);
    expect(StripeHostedUrlSchema.safeParse('https://notstripe.com/a').success).toBe(false);
  });
});
