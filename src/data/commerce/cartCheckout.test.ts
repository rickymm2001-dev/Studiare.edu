/* eslint-disable @typescript-eslint/unbound-method -- los espías de vi.fn se comparan sin llamarlos */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { fetchCheckoutStatus, quoteCart, startCartCheckout } from './cartCheckout';

const A = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e51';
const B = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e52';
const CHECKOUT = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

// Montos inventados para las pruebas, no de ningún producto
const okReply = {
  ok: true,
  lines: [
    {
      product_id: A,
      title: 'Curso de prueba A',
      kind: 'block',
      list_mxn: 100,
      discount_mxn: 10,
      charged_mxn: 90,
      list_cents: 10000,
      discount_cents: 1000,
      amount_cents: 9000,
    },
    {
      product_id: B,
      title: 'Curso de prueba B',
      kind: 'lesson',
      list_mxn: 50,
      discount_mxn: 0,
      charged_mxn: 50,
      list_cents: 5000,
      discount_cents: 0,
      amount_cents: 5000,
    },
  ],
  list_total_mxn: 150,
  discount_total_mxn: 10,
  charged_total_mxn: 140,
  amount_cents: 14000,
  coupon_id: '8f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f',
  coupon_code: 'PRUEBA10',
  oxxo_max_mxn: 5000,
};

const rpcCloud = (reply: { data?: unknown; error?: unknown } | Error) =>
  ({
    rpc: vi.fn(() => (reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply))),
    functions: {
      invoke: vi.fn(() =>
        reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply),
      ),
    },
  }) as unknown as SupabaseClient;

const failure = (status: number, body: Record<string, unknown>) => ({
  error: { context: new Response(JSON.stringify(body), { status }) },
});

describe('quoteCart', () => {
  it('lee la cotización del servidor tal cual, con su total en centavos', async () => {
    const cloud = rpcCloud({ data: okReply });
    const result = await quoteCart(cloud, [A, B], ' prueba10 ');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.quote.amountCents).toBe(14000);
    expect(result.quote.chargedMxn).toBe(140);
    expect(result.quote.discountMxn).toBe(10);
    expect(result.quote.couponCode).toBe('PRUEBA10');
    expect(result.quote.oxxoMaxMxn).toBe(5000);
    expect(result.quote.lines.map((line) => line.title)).toEqual([
      'Curso de prueba A',
      'Curso de prueba B',
    ]);
    expect(cloud.rpc).toHaveBeenCalledWith('quote_course_cart', {
      p_products: [A, B],
      p_coupon: 'prueba10',
    });
  });

  it('lee los créditos, y manda la elección del alumno solo cuando la hizo', async () => {
    const cloud = rpcCloud({
      data: {
        ...okReply,
        coupon_code: null,
        credits_total_mxn: '30.00',
        credits: { available_mxn: '120.50', usable_mxn: 30, max_share_percent: 50 },
      },
    });
    const result = await quoteCart(cloud, [A], null, true);
    expect(cloud.rpc).toHaveBeenLastCalledWith('quote_course_cart', {
      p_products: [A],
      p_coupon: null,
      p_use_credits: true,
    });
    expect(result.ok && result.quote.creditsMxn).toBe(30);
    expect(result.ok && result.quote.credits).toEqual({
      availableMxn: 120.5,
      usableMxn: 30,
      maxSharePercent: 50,
      // La base de antes no manda limited_by_min
      withCoupon: false,
    });
    await quoteCart(cloud, [A], null, false);
    expect(cloud.rpc).toHaveBeenLastCalledWith(
      'quote_course_cart',
      expect.objectContaining({ p_use_credits: false }),
    );
  });

  it('lee un total en 0 con cupón y créditos, y el mínimo solo cuando frenó los créditos', async () => {
    const credits = {
      available_mxn: 500,
      usable_mxn: 140,
      max_share_percent: 100,
      limited_by_min: false,
      min_charge_mxn: 20,
    };
    const zero = await quoteCart(
      rpcCloud({
        data: {
          ...okReply,
          credits_total_mxn: 140,
          charged_total_mxn: '0.00',
          amount_cents: 0,
          credits,
        },
      }),
      [A, B],
      'PRUEBA10',
      true,
    );
    expect(zero.ok && zero.quote.amountCents).toBe(0);
    expect(zero.ok && zero.quote.chargedMxn).toBe(0);
    expect(zero.ok && zero.quote.couponCode).toBe('PRUEBA10');
    expect(zero.ok && zero.quote.creditsMxn).toBe(140);
    expect(zero.ok && zero.quote.credits).toEqual({
      availableMxn: 500,
      usableMxn: 140,
      maxSharePercent: 100,
      withCoupon: true,
    });
    const held = await quoteCart(
      rpcCloud({ data: { ...okReply, credits: { ...credits, limited_by_min: true } } }),
      [A, B],
      'PRUEBA10',
      true,
    );
    expect(held.ok && held.quote.credits?.heldForMinMxn).toBe(20);
  });

  it('un total bajo el mínimo trae los créditos con los que se cubre completo', async () => {
    const result = await quoteCart(
      rpcCloud({
        data: {
          ok: false,
          reason: 'min_charge',
          min_charge_mxn: 20,
          credits: {
            available_mxn: 50,
            usable_mxn: 15,
            max_share_percent: 100,
            limited_by_min: false,
            min_charge_mxn: 20,
          },
        },
      }),
      [A],
      'PRUEBA10',
    );
    expect(result).toMatchObject({
      ok: false,
      reason: 'min_charge',
      minChargeMxn: 20,
      credits: { availableMxn: 50, usableMxn: 15, maxSharePercent: 100, withCoupon: true },
    });
  });

  it('con los créditos apagados en el servidor quedan en null', async () => {
    const result = await quoteCart(rpcCloud({ data: okReply }), [A], null);
    expect(result.ok && result.quote.credits).toBeNull();
    expect(result.ok && result.quote.creditsMxn).toBe(0);
  });

  it('sin código manda null, y un tope de OXXO vacío queda en null', async () => {
    const cloud = rpcCloud({ data: { ...okReply, coupon_code: null, oxxo_max_mxn: null } });
    const result = await quoteCart(cloud, [A], '  ');
    expect(cloud.rpc).toHaveBeenCalledWith('quote_course_cart', {
      p_products: [A],
      p_coupon: null,
    });
    expect(result.ok && result.quote.oxxoMaxMxn).toBeNull();
    expect(result.ok && result.quote.couponCode).toBeNull();
  });

  it.each([
    ['already_owned', { product_id: A }],
    ['unavailable', { product_id: A }],
    ['no_price', { product_id: A }],
    ['cart_overlap', { product_ids: [A, B] }],
    ['too_many_items', { max_items: 10 }],
    ['min_charge', { min_charge_mxn: 20 }],
    ['invalid', {}],
  ])('traduce el rechazo %s', async (reason, extra) => {
    const cloud = rpcCloud({ data: { ok: false, reason, oxxo_max_mxn: null, ...extra } });
    const result = await quoteCart(cloud, [A, B], null);
    expect(result).toMatchObject({ ok: false, reason, oxxoMaxMxn: null });
  });

  it.each([
    'not_found',
    'inactive',
    'not_started',
    'expired',
    'exhausted',
    'user_limit',
    'not_applicable',
  ])('trae el motivo del cupón %s', async (couponReason) => {
    const cloud = rpcCloud({
      data: { ok: false, reason: 'coupon_invalid', coupon_reason: couponReason },
    });
    expect(await quoteCart(cloud, [A], 'X')).toMatchObject({
      ok: false,
      reason: 'coupon_invalid',
      couponReason,
    });
  });

  it('un motivo de cupón desconocido cuenta como código que no existe', async () => {
    const cloud = rpcCloud({
      data: { ok: false, reason: 'coupon_invalid', coupon_reason: 'inventado' },
    });
    expect(await quoteCart(cloud, [A], 'X')).toMatchObject({ couponReason: 'not_found' });
  });

  it('distingue sin sesión, otro dispositivo y fallo', async () => {
    expect(await quoteCart(rpcCloud({ error: { code: '28000' } }), [A], null)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(await quoteCart(rpcCloud({ error: { code: '42501' } }), [A], null)).toEqual({
      ok: false,
      reason: 'device',
    });
    expect(await quoteCart(rpcCloud({ error: { code: '500' } }), [A], null)).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await quoteCart(rpcCloud(new Error('red')), [A], null)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('una respuesta que no se entiende es un fallo', async () => {
    expect(await quoteCart(rpcCloud({ data: { ok: true, lines: [] } }), [A], null)).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await quoteCart(rpcCloud({ data: { ok: false, reason: 'rara' } }), [A], null)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('startCartCheckout', () => {
  const input = {
    productIds: [A, B],
    method: 'oxxo' as const,
    couponCode: 'PRUEBA10',
    expectedTotalCents: 14000,
  };

  it('manda los cursos, el método, el cupón y el total que el alumno vio, y nada más', async () => {
    const cloud = rpcCloud({
      data: { status: 'open', checkoutId: CHECKOUT, url: 'https://checkout.stripe.com/c/pay/cs_1' },
    });
    const result = await startCartCheckout(cloud, input);
    expect(result).toEqual({
      ok: true,
      kind: 'open',
      checkoutId: CHECKOUT,
      url: 'https://checkout.stripe.com/c/pay/cs_1',
    });
    expect(cloud.functions.invoke).toHaveBeenCalledWith('create-cart-checkout', {
      body: {
        productIds: [A, B],
        method: 'oxxo',
        couponCode: 'PRUEBA10',
        expectedTotalCents: 14000,
      },
    });
  });

  it('rechaza una dirección que no es de Stripe', async () => {
    const cloud = rpcCloud({
      data: { status: 'open', checkoutId: CHECKOUT, url: 'https://malo.com/pagar' },
    });
    expect(await startCartCheckout(cloud, input)).toEqual({ ok: false, reason: 'unsafe_url' });
  });

  it('una compra en 0 vuelve pagada, sin dirección a la que ir', async () => {
    const cloud = rpcCloud({ data: { status: 'paid', checkoutId: CHECKOUT } });
    expect(
      await startCartCheckout(cloud, { ...input, expectedTotalCents: 0, useCredits: true }),
    ).toEqual({ ok: true, kind: 'paid', checkoutId: CHECKOUT });
  });

  it('entiende un pago que ya está en espera', async () => {
    const cloud = rpcCloud({
      data: { status: 'pending_payment', checkoutId: CHECKOUT, method: 'spei' },
    });
    expect(await startCartCheckout(cloud, input)).toEqual({
      ok: true,
      kind: 'pending_payment',
      checkoutId: CHECKOUT,
      method: 'spei',
    });
  });

  it('una ficha sin pagar que estorba trae su id, y al descartarla viaja en la petición', async () => {
    expect(
      await startCartCheckout(
        rpcCloud(failure(409, { error: 'pending_overlap', checkoutId: CHECKOUT, voucher: true })),
        input,
      ),
    ).toEqual({
      ok: false,
      reason: 'pending_overlap',
      waiting: { kind: 'checkout', id: CHECKOUT },
    });
    // Un pago en camino trae su id sin voucher. Ese no se ofrece cancelar
    expect(
      await startCartCheckout(
        rpcCloud(failure(409, { error: 'pending_overlap', checkoutId: CHECKOUT })),
        input,
      ),
    ).toEqual({ ok: false, reason: 'pending_overlap' });
    const cloud = rpcCloud({
      data: { status: 'pending_payment', checkoutId: CHECKOUT, method: 'oxxo', voucher: true },
    });
    expect(await startCartCheckout(cloud, { ...input, discardCheckoutId: A })).toMatchObject({
      kind: 'pending_payment',
      voucher: true,
    });
    expect(cloud.functions.invoke).toHaveBeenCalledWith('create-cart-checkout', {
      body: expect.objectContaining({ discardCheckoutId: A }) as unknown,
    });
  });

  it('si el total cambió trae el total nuevo en centavos', async () => {
    const cloud = rpcCloud(failure(409, { error: 'price_changed', amountCents: 12500 }));
    expect(await startCartCheckout(cloud, input)).toEqual({
      ok: false,
      reason: 'price_changed',
      amountCents: 12500,
    });
  });

  it('un cupón rechazado trae su motivo, y un curso rechazado su id', async () => {
    expect(
      await startCartCheckout(
        rpcCloud(failure(422, { error: 'coupon_invalid', couponReason: 'exhausted' })),
        input,
      ),
    ).toEqual({ ok: false, reason: 'coupon_invalid', couponReason: 'exhausted' });
    expect(
      await startCartCheckout(
        rpcCloud(failure(409, { error: 'already_owned', productId: A })),
        input,
      ),
    ).toEqual({ ok: false, reason: 'already_owned', productId: A });
  });

  it.each([
    [400, 'invalid'],
    [401, 'unauthorized'],
    [404, 'unavailable'],
    [409, 'no_price'],
    [409, 'pending_overlap'],
    [409, 'cart_overlap'],
    [400, 'too_many_items'],
    [409, 'method_limit'],
    [409, 'min_charge'],
    [502, 'provider'],
    [503, 'not_configured'],
  ])('traduce el código %i %s del servidor', async (status, code) => {
    expect(await startCartCheckout(rpcCloud(failure(status, { error: code })), input)).toEqual({
      ok: false,
      reason: code,
    });
  });

  describe('con Mercado Pago', () => {
    const mp = {
      productIds: [A],
      method: 'mercadopago' as const,
      couponCode: null,
      expectedTotalCents: 9000,
    };
    const MP_URL = 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=123456789-abc';

    it('manda el método mercadopago y abre la dirección de Checkout Pro', async () => {
      const cloud = rpcCloud({ data: { status: 'open', checkoutId: CHECKOUT, url: MP_URL } });
      expect(await startCartCheckout(cloud, mp)).toEqual({
        ok: true,
        kind: 'open',
        checkoutId: CHECKOUT,
        url: MP_URL,
      });
      expect(cloud.functions.invoke).toHaveBeenCalledWith('create-cart-checkout', {
        body: {
          productIds: [A],
          method: 'mercadopago',
          couponCode: null,
          expectedTotalCents: 9000,
        },
      });
    });

    it('acepta la dirección de pruebas de Mercado Pago', async () => {
      const url = 'https://sandbox.mercadopago.com.mx/checkout/v1/redirect?pref_id=1-a';
      const cloud = rpcCloud({ data: { status: 'open', checkoutId: CHECKOUT, url } });
      expect(await startCartCheckout(cloud, mp)).toMatchObject({ ok: true, url });
    });

    it('rechaza una dirección de Stripe o de otro dominio cuando el método es Mercado Pago', async () => {
      for (const url of [
        'https://checkout.stripe.com/c/pay/cs_1',
        'https://notmercadopago.com/x',
      ]) {
        const cloud = rpcCloud({ data: { status: 'open', checkoutId: CHECKOUT, url } });
        expect(await startCartCheckout(cloud, mp), url).toEqual({
          ok: false,
          reason: 'unsafe_url',
        });
      }
      // Y una de Mercado Pago no se abre si el método es de Stripe
      const cloud = rpcCloud({ data: { status: 'open', checkoutId: CHECKOUT, url: MP_URL } });
      expect(await startCartCheckout(cloud, input)).toEqual({ ok: false, reason: 'unsafe_url' });
    });

    it('entiende un pago de Mercado Pago que ya está en espera', async () => {
      const cloud = rpcCloud({
        data: { status: 'pending_payment', checkoutId: CHECKOUT, method: 'mercadopago' },
      });
      expect(await startCartCheckout(cloud, mp)).toEqual({
        ok: true,
        kind: 'pending_payment',
        checkoutId: CHECKOUT,
        method: 'mercadopago',
      });
    });

    it('con la bandera apagada en el servidor contesta not_configured', async () => {
      expect(
        await startCartCheckout(rpcCloud(failure(503, { error: 'not_configured' })), mp),
      ).toEqual({ ok: false, reason: 'not_configured' });
    });
  });

  it('pasado el tope de peticiones lo dice', async () => {
    expect(
      await startCartCheckout(rpcCloud(failure(429, { error: 'rate_limited' })), input),
    ).toEqual({ ok: false, reason: 'rate_limited' });
  });

  it('lo desconocido y las caídas son failed', async () => {
    expect(await startCartCheckout(rpcCloud(failure(500, { error: 'rara' })), input)).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await startCartCheckout(rpcCloud(new Error('red')), input)).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await startCartCheckout(rpcCloud({ data: { status: 'otra' } }), input)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('fetchCheckoutStatus', () => {
  const row = {
    id: CHECKOUT,
    status: 'paid',
    method: 'card',
    list_total_mxn: 150,
    discount_total_mxn: 10,
    charged_total_mxn: 140,
    coupon_code: 'PRUEBA10',
    paid_at: '2027-01-02T10:00:00Z',
    expires_at: null,
    items: [
      {
        order_id: '5f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e51',
        product_id: A,
        title: 'Curso de prueba A',
        status: 'paid',
        charged_mxn: 90,
        discount_mxn: 10,
        has_access: true,
      },
    ],
  };

  it('lee la compra y sus cursos', async () => {
    const cloud = rpcCloud({ data: [row] });
    const result = await fetchCheckoutStatus(cloud, CHECKOUT);
    expect(cloud.rpc).toHaveBeenCalledWith('my_checkout_status', { p_checkout: CHECKOUT });
    expect(result.ok && result.checkout.chargedMxn).toBe(140);
    expect(result.ok && result.checkout.items[0]?.hasAccess).toBe(true);
    expect(result.ok && result.checkout.couponCode).toBe('PRUEBA10');
  });

  it('lee una compra de Mercado Pago en espera y rechaza un método desconocido', async () => {
    const pending = { ...row, status: 'pending', method: 'mercadopago', paid_at: null };
    const result = await fetchCheckoutStatus(rpcCloud({ data: [pending] }), CHECKOUT);
    expect(result.ok && result.checkout.method).toBe('mercadopago');
    expect(result.ok && result.checkout.status).toBe('pending');
    expect(
      await fetchCheckoutStatus(rpcCloud({ data: [{ ...row, method: 'paypal' }] }), CHECKOUT),
    ).toEqual({ ok: false, reason: 'failed' });
  });

  it('una compra ajena o que no existe es not_found', async () => {
    expect(await fetchCheckoutStatus(rpcCloud({ data: [] }), CHECKOUT)).toEqual({
      ok: false,
      reason: 'not_found',
    });
  });

  it('distingue el dispositivo, el fallo y la respuesta rota', async () => {
    expect(await fetchCheckoutStatus(rpcCloud({ error: { code: '42501' } }), CHECKOUT)).toEqual({
      ok: false,
      reason: 'device',
    });
    expect(await fetchCheckoutStatus(rpcCloud({ error: { code: '500' } }), CHECKOUT)).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await fetchCheckoutStatus(rpcCloud({ data: [{ id: 'x' }] }), CHECKOUT)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});
/* eslint-enable @typescript-eslint/unbound-method -- fin del bloque de espías */

describe('startCartCheckout con los botones de Apple Pay y Google Pay', () => {
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  // Una nube que guarda los cuerpos que recibió create-cart-checkout
  const bodiesCloud = (data: unknown) => {
    const bodies: Record<string, unknown>[] = [];
    const cloud = {
      functions: {
        invoke: (_name: string, init: { body: Record<string, unknown> }) => {
          bodies.push(init.body);
          return Promise.resolve({ data, error: null });
        },
      },
    } as unknown as SupabaseClient;
    return { cloud, bodies };
  };
  const walletInput = {
    productIds: [A],
    method: 'card' as const,
    couponCode: null,
    expectedTotalCents: 9000,
    wallet: true,
  };
  const walletReply = { status: 'wallet', checkoutId: CHECKOUT, clientSecret: 'cs_1_secret_x' };

  it('pide ui wallet, lee el secreto y recuerda la compra para soltarla después', async () => {
    store.clear();
    const { cloud, bodies } = bodiesCloud(walletReply);
    expect(await startCartCheckout(cloud, walletInput)).toEqual({
      ok: true,
      kind: 'wallet',
      checkoutId: CHECKOUT,
      clientSecret: 'cs_1_secret_x',
    });
    expect(bodies[0]).toEqual({
      productIds: [A],
      method: 'card',
      couponCode: null,
      expectedTotalCents: 9000,
      ui: 'wallet',
    });
    expect(store.size).toBe(1);
  });

  it('la misma compra no se suelta a sí misma, y otra la manda como release', async () => {
    const same = bodiesCloud(walletReply);
    await startCartCheckout(same.cloud, walletInput);
    expect(same.bodies[0]?.release).toBeUndefined();
    const mp = bodiesCloud({
      status: 'open',
      checkoutId: CHECKOUT,
      url: 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=1-abc',
    });
    await startCartCheckout(mp.cloud, {
      productIds: [A],
      method: 'mercadopago',
      couponCode: null,
      expectedTotalCents: 9000,
    });
    expect(mp.bodies[0]?.release).toEqual({
      productIds: [A],
      couponCode: null,
      expectedTotalCents: 9000,
    });
    // Abierta la otra, ya no queda nada que soltar
    expect(store.size).toBe(0);
  });

  it('sin wallet no acepta una sesión de botones', async () => {
    store.clear();
    const { cloud } = bodiesCloud(walletReply);
    const result = await startCartCheckout(cloud, { ...walletInput, wallet: false });
    expect(result).toEqual({ ok: false, reason: 'failed' });
  });
});
