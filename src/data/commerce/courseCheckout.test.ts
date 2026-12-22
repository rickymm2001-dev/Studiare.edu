import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { fetchOrderStatus, fetchProductPrice, startCourseCheckout } from './courseCheckout';

const ORDER = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const PRODUCT = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

const cloudWith = (result: { data?: unknown; error?: unknown } | Error) =>
  ({
    functions: {
      invoke: vi.fn(() =>
        result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
      ),
    },
    rpc: vi.fn(() => (result instanceof Error ? Promise.reject(result) : Promise.resolve(result))),
  }) as unknown as SupabaseClient;

const failure = (status: number, error: string) => ({
  error: { context: new Response(JSON.stringify({ error }), { status }) },
});

describe('startCourseCheckout', () => {
  it('manda solo el producto y el método', async () => {
    const invoke = vi.fn(() =>
      Promise.resolve({
        data: {
          status: 'open',
          orderId: ORDER,
          url: 'https://checkout.stripe.com/c/pay/cs_test_1',
        },
      }),
    );
    const cloud = { functions: { invoke } } as unknown as SupabaseClient;
    const result = await startCourseCheckout(cloud, PRODUCT, 'oxxo');
    expect(result).toEqual({
      ok: true,
      kind: 'open',
      orderId: ORDER,
      url: 'https://checkout.stripe.com/c/pay/cs_test_1',
    });
    expect(invoke).toHaveBeenCalledWith('create-course-checkout', {
      body: { productId: PRODUCT, method: 'oxxo' },
    });
  });

  it('rechaza una dirección que no es de Stripe', async () => {
    const cloud = cloudWith({
      data: { status: 'open', orderId: ORDER, url: 'https://malo.com/pagar' },
    });
    expect(await startCourseCheckout(cloud, PRODUCT, 'card')).toEqual({
      ok: false,
      reason: 'unsafe_url',
    });
  });

  it('entiende un pago que ya está en espera', async () => {
    const cloud = cloudWith({
      data: { status: 'pending_payment', orderId: ORDER, method: 'spei' },
    });
    expect(await startCourseCheckout(cloud, PRODUCT, 'card')).toEqual({
      ok: true,
      kind: 'pending_payment',
      orderId: ORDER,
      method: 'spei',
    });
  });

  it('traduce los códigos del servidor y lo desconocido a failed', async () => {
    expect(
      await startCourseCheckout(cloudWith(failure(409, 'already_owned')), PRODUCT, 'card'),
    ).toEqual({
      ok: false,
      reason: 'already_owned',
    });
    expect(
      await startCourseCheckout(cloudWith(failure(429, 'rate_limited')), PRODUCT, 'card'),
    ).toEqual({ ok: false, reason: 'rate_limited' });
    expect(await startCourseCheckout(cloudWith(failure(500, 'raro')), PRODUCT, 'card')).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await startCourseCheckout(cloudWith({ data: { nada: 1 } }), PRODUCT, 'card')).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await startCourseCheckout(cloudWith(new Error('red')), PRODUCT, 'card')).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('fetchOrderStatus', () => {
  const row = {
    id: ORDER,
    status: 'paid',
    method: 'card',
    title: 'Mediastino',
    charged_mxn: '120.00',
    paid_at: '2026-12-10T10:00:00Z',
    expires_at: null,
    has_access: true,
  };

  it('lee la orden propia', async () => {
    const result = await fetchOrderStatus(cloudWith({ data: [row] }), ORDER);
    expect(result).toMatchObject({
      ok: true,
      order: { status: 'paid', hasAccess: true, chargedMxn: 120 },
    });
  });

  it('lee la orden hija de una compra con Mercado Pago', async () => {
    const pending = {
      ...row,
      status: 'pending',
      method: 'mercadopago',
      paid_at: null,
      has_access: false,
    };
    expect(await fetchOrderStatus(cloudWith({ data: [pending] }), ORDER)).toMatchObject({
      ok: true,
      order: { status: 'pending', method: 'mercadopago' },
    });
  });

  it('sin sesión el mismo 42501 da signed_out, y con sesión sigue siendo device', async () => {
    const denied = (session: unknown) =>
      ({
        rpc: vi.fn(() => Promise.resolve({ error: { code: '42501', message: 'x' } })),
        auth: { getSession: vi.fn(() => Promise.resolve({ data: { session } })) },
      }) as unknown as SupabaseClient;
    expect(await fetchOrderStatus(denied(null), ORDER)).toEqual({
      ok: false,
      reason: 'signed_out',
    });
    expect(await fetchOrderStatus(denied({ user: { id: 'u' } }), ORDER)).toEqual({
      ok: false,
      reason: 'device',
    });
  });

  it('un dispositivo que no es el activo da device, no un error genérico', async () => {
    expect(
      await fetchOrderStatus(cloudWith({ error: { code: '42501', message: 'x' } }), ORDER),
    ).toEqual({
      ok: false,
      reason: 'device',
    });
  });

  it('sin renglón es not_found y con error es failed', async () => {
    expect(await fetchOrderStatus(cloudWith({ data: [] }), ORDER)).toEqual({
      ok: false,
      reason: 'not_found',
    });
    expect(await fetchOrderStatus(cloudWith({ error: { message: 'x' } }), ORDER)).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(
      await fetchOrderStatus(cloudWith({ data: [{ ...row, status: 'otro' }] }), ORDER),
    ).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('fetchProductPrice', () => {
  it('devuelve el precio vigente o null', async () => {
    const make = (data: unknown, error: unknown = null) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: () => Promise.resolve({ data, error }),
      };
      return { from: () => chain } as unknown as SupabaseClient;
    };
    expect(await fetchProductPrice(make({ amount_mxn: '99.50' }), PRODUCT)).toBe(99.5);
    expect(await fetchProductPrice(make(null), PRODUCT)).toBeNull();
    expect(await fetchProductPrice(make(null, { message: 'x' }), PRODUCT)).toBeNull();
  });
});
