import { describe, expect, it } from 'vitest';
import type { AuthenticatedUser, CheckoutContext, FunctionEnv } from './billingTypes.ts';
import {
  cartResultUrl,
  cartSessionParams,
  handleCartEvent,
  handleCreateCartCheckout,
} from './courseCart.ts';
import type { CourseCheckoutDeps, CourseRpcResult } from './courseCheckout.ts';

// Montos de prueba. No son precios reales
const USER = '11111111-1111-4111-8111-111111111111';
const P1 = '22222222-2222-4222-8222-222222222221';
const P2 = '22222222-2222-4222-8222-222222222222';
const CHECKOUT = '44444444-4444-4444-8444-444444444444';
const O1 = '33333333-3333-4333-8333-333333333331';
const O2 = '33333333-3333-4333-8333-333333333332';
const APP = 'https://app.ejemplo.mx';
// Con la página de Stripe abierta. Cerrada, que es como sale a producción, tiene su propia prueba
const ENV: FunctionEnv = {
  STRIPE_SECRET_KEY: 'sk_test_falsa',
  APP_URL: APP,
  COURSE_STRIPE_HOSTED: 'true',
};

interface Call {
  name: string;
  args: Record<string, unknown>;
}

function fakeRpc(replies: Record<string, CourseRpcResult | CourseRpcResult[]>) {
  const calls: Call[] = [];
  const queue = new Map(
    Object.entries(replies).map(([name, value]) => [
      name,
      Array.isArray(value) ? [...value] : [value],
    ]),
  );
  const rpc = (name: string, args: unknown): Promise<CourseRpcResult> => {
    calls.push({ name, args: args as Record<string, unknown> });
    const list = queue.get(name);
    if (!list) return Promise.resolve({ ok: true, data: null });
    const next = list.length > 1 ? list.shift() : list[0];
    return Promise.resolve(next ?? { ok: true, data: null });
  };
  return { rpc, calls };
}

const okData = (data: unknown): CourseRpcResult => ({ ok: true, data });
const dbError: CourseRpcResult = { ok: false, status: 500, code: 'XX000' };
const missingFunction: CourseRpcResult = { ok: false, status: 404, code: 'PGRST202' };

interface StripeCall {
  method: string;
  path: string;
  body: string;
}

function fakeStripe(routes: Record<string, { status?: number; body: unknown }>) {
  const calls: StripeCall[] = [];
  const impl = (input: unknown, init?: { method?: string; body?: unknown }): Promise<Response> => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    calls.push({
      method,
      path: url.pathname,
      body: init?.body instanceof URLSearchParams ? init.body.toString() : '',
    });
    const route = routes[`${method} ${url.pathname}`];
    if (!route) return Promise.resolve(new Response('{}', { status: 404 }));
    return Promise.resolve(
      new Response(JSON.stringify(route.body), { status: route.status ?? 200 }),
    );
  };
  return { fetch: impl as unknown as typeof fetch, calls };
}

const lines = [
  {
    order_id: O1,
    product_id: P1,
    title: 'Mediastino',
    list_cents: 10000,
    discount_cents: 1000,
    amount_cents: 9000,
  },
  {
    order_id: O2,
    product_id: P2,
    title: 'Corazón',
    list_cents: 30000,
    discount_cents: 3000,
    amount_cents: 27000,
  },
];

const opened = (extra: Record<string, unknown> = {}) =>
  okData({
    ok: true,
    existing: false,
    checkout_id: CHECKOUT,
    checkout_session_id: null,
    method: 'card',
    amount_cents: 36000,
    coupon_code: 'BIENVENIDA',
    lines,
    ...extra,
  });

function deps(
  rpc: CourseCheckoutDeps['rpc'],
  stripe: typeof fetch,
  user: AuthenticatedUser | null = { id: USER, email: 'alumno@ejemplo.mx' },
): CourseCheckoutDeps & { lines: string[] } {
  const logLines: string[] = [];
  return {
    env: ENV,
    fetch: stripe,
    now: () => Date.parse('2026-12-10T10:00:00Z'),
    log: (line) => logLines.push(line),
    authenticate: () => Promise.resolve(user),
    checkoutContext: () =>
      Promise.resolve({ customerId: 'cus_1', oxxoExpiresDays: 3 } as unknown as CheckoutContext),
    linkCustomer: () => Promise.resolve(),
    rpc,
    lines: logLines,
  };
}

const body = (extra: Record<string, unknown> = {}) => ({
  productIds: [P1, P2],
  method: 'card',
  couponCode: 'bienvenida',
  expectedTotalCents: 36000,
  ...extra,
});

const post = (payload: unknown) =>
  new Request('https://f.ejemplo.mx/create-cart-checkout', {
    method: 'POST',
    headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });

const readJson = async (response: Response) => (await response.json()) as Record<string, unknown>;

describe('cartSessionParams', () => {
  const base = {
    appUrl: APP,
    userId: USER,
    customerId: 'cus_1',
    checkoutId: CHECKOUT,
    lines: [
      {
        orderId: O1,
        productId: P1,
        title: 'Mediastino',
        amountCents: 9000,
        discountCents: 1000,
        creditsCents: 0,
      },
      {
        orderId: O2,
        productId: P2,
        title: 'Corazón',
        amountCents: 27000,
        discountCents: 3000,
        creditsCents: 0,
      },
    ],
    couponCode: 'BIENVENIDA',
    oxxoExpiresDays: 3,
    nowMs: Date.parse('2026-12-10T10:00:00Z'),
  } as const;

  it('un renglón por curso con su monto ya descontado y sin códigos de promoción de Stripe', () => {
    const p = cartSessionParams({ ...base, method: 'card' });
    expect(p.get('mode')).toBe('payment');
    expect(p.get('line_items[0][price_data][unit_amount]')).toBe('9000');
    expect(p.get('line_items[1][price_data][unit_amount]')).toBe('27000');
    expect(p.get('line_items[0][price_data][currency]')).toBe('mxn');
    expect(p.get('line_items[1][price_data][product_data][name]')).toBe('Corazón');
    expect(p.get('line_items[0][quantity]')).toBe('1');
    expect(p.get('line_items[2][price_data][unit_amount]')).toBeNull();
    expect(p.get('allow_promotion_codes')).toBeNull();
    expect([...p.keys()].some((k) => k.startsWith('discounts'))).toBe(false);
    expect([...p.keys()].some((k) => k.includes('automatic_tax'))).toBe(false);
    expect(p.get('metadata[mode]')).toBe('course_cart');
    expect(p.get('metadata[checkout_id]')).toBe(CHECKOUT);
    expect(p.get('payment_intent_data[metadata][checkout_id]')).toBe(CHECKOUT);
    expect(p.get('payment_intent_data[metadata][mode]')).toBe('course_cart');
    expect(p.get('metadata[coupon]')).toBe('BIENVENIDA');
    expect(p.get('metadata[order_id]')).toBeNull();
    expect(p.get('success_url')).toBe(cartResultUrl(APP, CHECKOUT));
    expect(p.get('success_url')).toContain('/compra/resultado?carrito=');
    expect(p.get('cancel_url')).toBe(cartResultUrl(APP, CHECKOUT, 'cancelado'));
    expect(p.get('expires_at')).not.toBeNull();
  });

  it('OXXO y SPEI llevan sus opciones, y sin cupón no hay descripción de descuento', () => {
    const oxxo = cartSessionParams({ ...base, method: 'oxxo', couponCode: null });
    expect(oxxo.get('allowed_payment_method_types[0]')).toBe('oxxo');
    expect(oxxo.get('payment_method_options[oxxo][expires_after_days]')).toBe('3');
    expect(oxxo.get('expires_at')).toBeNull();
    expect(oxxo.get('line_items[0][price_data][product_data][description]')).toBeNull();
    expect(oxxo.get('metadata[coupon]')).toBeNull();
    const credits = cartSessionParams({
      ...base,
      method: 'card',
      couponCode: null,
      lines: [{ ...base.lines[0], discountCents: 0, creditsCents: 2550 }],
    });
    expect(credits.get('line_items[0][price_data][unit_amount]')).toBe('9000');
    expect(credits.get('line_items[0][price_data][product_data][description]')).toBe(
      'Ya descontamos 25.5 de tus créditos',
    );
    const both = cartSessionParams({
      ...base,
      method: 'card',
      lines: [{ ...base.lines[0], creditsCents: 2550 }],
    });
    expect(both.get('line_items[0][price_data][product_data][description]')).toBe(
      'Incluye el descuento del cupón BIENVENIDA. Ya descontamos 25.5 de tus créditos',
    );
    const spei = cartSessionParams({ ...base, method: 'spei' });
    expect(spei.get('allowed_payment_method_types[0]')).toBe('customer_balance');
    expect(spei.get('payment_method_options[customer_balance][bank_transfer][type]')).toBe(
      'mx_bank_transfer',
    );
  });
});

describe('handleCreateCartCheckout', () => {
  const sessionCreated = {
    'POST /v1/checkout/sessions': {
      body: {
        id: 'cs_test_1',
        url: 'https://checkout.stripe.com/c/1',
        amount_total: 36000,
        expires_at: 1797000000,
      },
    },
  };

  it('abre la compra con lo que dice la base y la sesión cobra la suma de los renglones', async () => {
    const db = fakeRpc({ open_course_checkout: opened(), attach_cart_session: okData(true) });
    const stripe = fakeStripe(sessionCreated);
    const response = await handleCreateCartCheckout(post(body()), deps(db.rpc, stripe.fetch));
    expect(response.status).toBe(200);
    expect(await readJson(response)).toEqual({
      status: 'open',
      checkoutId: CHECKOUT,
      url: 'https://checkout.stripe.com/c/1',
    });
    expect(db.calls[0]).toEqual({
      name: 'open_course_checkout',
      args: {
        p_user: USER,
        p_products: [P1, P2],
        p_method: 'card',
        p_coupon: 'BIENVENIDA',
        p_expected_cents: 36000,
      },
    });
    const sent = new URLSearchParams(stripe.calls[0]?.body);
    expect(sent.get('line_items[0][price_data][unit_amount]')).toBe('9000');
    expect(sent.get('line_items[1][price_data][unit_amount]')).toBe('27000');
    expect(sent.get('allow_promotion_codes')).toBeNull();
    expect(db.calls[1]?.name).toBe('attach_cart_session');
    expect(db.calls[1]?.args).toMatchObject({ p_checkout: CHECKOUT, p_session: 'cs_test_1' });
  });

  it('useCredits llega a la base solo cuando el alumno los usó, y el renglón lo dice en Stripe', async () => {
    const base = opened() as {
      ok: true;
      data: Record<string, unknown> & { lines: Record<string, unknown>[] };
    };
    const credited = {
      ...base.data,
      coupon_code: null,
      credits_total_mxn: 10,
      lines: base.data.lines.map((line) => ({ ...line, discount_cents: 0, credits_cents: 500 })),
    };
    const db = fakeRpc({
      open_course_checkout: { ...base, data: credited },
      attach_cart_session: okData(true),
    });
    const stripe = fakeStripe(sessionCreated);
    const response = await handleCreateCartCheckout(
      post(body({ couponCode: null, useCredits: true })),
      deps(db.rpc, stripe.fetch),
    );
    expect(response.status).toBe(200);
    expect(db.calls[0]?.args).toMatchObject({ p_coupon: null, p_use_credits: true });
    const sent = new URLSearchParams(stripe.calls[0]?.body);
    expect(sent.get('line_items[0][price_data][product_data][description]')).toBe(
      'Ya descontamos 5 de tus créditos',
    );
    // El total sigue siendo el de la base, sin descuentos de Stripe
    expect(sent.get('line_items[0][price_data][unit_amount]')).toBe('9000');
  });

  it('rechaza cuerpos inválidos sin llamar a la base', async () => {
    for (const bad of [
      body({ productIds: [] }),
      body({ productIds: [P1, P1] }),
      body({ productIds: ['x'] }),
      body({ method: 'paypal' }),
      body({ expectedTotalCents: 0 }),
      body({ expectedTotalCents: 0, useCredits: false }),
      body({ expectedTotalCents: -1, useCredits: true }),
      // Los botones de Apple Pay abren solos. Con un 0 comprarían sin que nadie confirme
      body({ expectedTotalCents: 0, useCredits: true, ui: 'wallet' }),
      body({ release: { productIds: [P1], expectedTotalCents: 0, useCredits: true } }),
      body({ expectedTotalCents: 12.5 }),
      body({ expectedTotalCents: undefined }),
      body({ couponCode: 'no válido!' }),
      body({ couponCode: 7 }),
      body({ useCredits: 'sí' }),
    ]) {
      const db = fakeRpc({});
      const response = await handleCreateCartCheckout(
        post(bad),
        deps(db.rpc, fakeStripe({}).fetch),
      );
      expect(response.status).toBe(400);
      expect(db.calls).toHaveLength(0);
    }
  });

  it('sin sesión contesta 401', async () => {
    const db = fakeRpc({});
    const response = await handleCreateCartCheckout(
      post(body()),
      deps(db.rpc, fakeStripe({}).fetch, null),
    );
    expect(response.status).toBe(401);
    expect(db.calls).toHaveLength(0);
  });

  it('pasa al navegador el total vigente si cambió y el motivo del cupón', async () => {
    let db = fakeRpc({
      open_course_checkout: okData({ ok: false, reason: 'price_changed', amount_cents: 37000 }),
    });
    let response = await handleCreateCartCheckout(post(body()), deps(db.rpc, fakeStripe({}).fetch));
    expect(response.status).toBe(409);
    expect(await readJson(response)).toEqual({ error: 'price_changed', amountCents: 37000 });

    db = fakeRpc({
      open_course_checkout: okData({
        ok: false,
        reason: 'coupon_invalid',
        coupon_reason: 'exhausted',
      }),
    });
    response = await handleCreateCartCheckout(post(body()), deps(db.rpc, fakeStripe({}).fetch));
    expect(response.status).toBe(422);
    expect(await readJson(response)).toEqual({
      error: 'coupon_invalid',
      couponReason: 'exhausted',
    });

    db = fakeRpc({
      open_course_checkout: okData({ ok: false, reason: 'already_owned', product_id: P2 }),
    });
    response = await handleCreateCartCheckout(post(body()), deps(db.rpc, fakeStripe({}).fetch));
    expect(response.status).toBe(409);
    expect(await readJson(response)).toEqual({ error: 'already_owned', productId: P2 });
  });

  it('no ofrece una compra cuyos renglones no suman el total de la base', async () => {
    const db = fakeRpc({ open_course_checkout: opened({ amount_cents: 36001 }) });
    const stripe = fakeStripe(sessionCreated);
    const response = await handleCreateCartCheckout(post(body()), deps(db.rpc, stripe.fetch));
    expect(response.status).toBe(502);
    expect(stripe.calls).toHaveLength(0);
  });

  it('si Stripe cobraría otro total la sesión se vence y no se liga', async () => {
    const db = fakeRpc({ open_course_checkout: opened(), attach_cart_session: okData(true) });
    const stripe = fakeStripe({
      'POST /v1/checkout/sessions': {
        body: { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/1', amount_total: 40000 },
      },
      'POST /v1/checkout/sessions/cs_test_1/expire': { body: { status: 'expired' } },
    });
    const response = await handleCreateCartCheckout(post(body()), deps(db.rpc, stripe.fetch));
    expect(response.status).toBe(502);
    expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
    expect(stripe.calls.map((c) => c.path)).toContain('/v1/checkout/sessions/cs_test_1/expire');
  });

  it('una compra con sesión abierta y la misma forma de pago devuelve la misma dirección', async () => {
    const db = fakeRpc({
      open_course_checkout: opened({ existing: true, checkout_session_id: 'cs_test_1' }),
    });
    const stripe = fakeStripe({
      'GET /v1/checkout/sessions/cs_test_1': {
        body: { status: 'open', url: 'https://checkout.stripe.com/c/1' },
      },
    });
    const response = await handleCreateCartCheckout(post(body()), deps(db.rpc, stripe.fetch));
    expect(await readJson(response)).toEqual({
      status: 'open',
      checkoutId: CHECKOUT,
      url: 'https://checkout.stripe.com/c/1',
    });
    expect(stripe.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('otra forma de pago vence la sesión, cierra la compra por su sesión y abre otra', async () => {
    const db = fakeRpc({
      open_course_checkout: [
        opened({ existing: true, checkout_session_id: 'cs_test_1' }),
        opened({ method: 'oxxo' }),
      ],
      close_cart_for_session: okData(true),
      attach_cart_session: okData(true),
    });
    const stripe = fakeStripe({
      'GET /v1/checkout/sessions/cs_test_1': { body: { status: 'open', url: 'https://x' } },
      'POST /v1/checkout/sessions/cs_test_1/expire': { body: { status: 'expired' } },
      ...sessionCreated,
    });
    const response = await handleCreateCartCheckout(
      post(body({ method: 'oxxo' })),
      deps(db.rpc, stripe.fetch),
    );
    expect(response.status).toBe(200);
    expect(db.calls.map((c) => c.name)).toEqual([
      'open_course_checkout',
      'close_cart_for_session',
      'open_course_checkout',
      'attach_cart_session',
    ]);
    expect(db.calls[1]?.args).toEqual({
      p_checkout: CHECKOUT,
      p_session: 'cs_test_1',
      p_status: 'canceled',
    });
  });

  it('si el aviso de Stripe cerró la compra primero se abre otra, no se inventa un pago pendiente', async () => {
    for (const status of ['open', 'expired']) {
      const db = fakeRpc({
        open_course_checkout: [
          opened({ existing: true, checkout_session_id: 'cs_test_1' }),
          opened({ method: 'oxxo' }),
        ],
        close_cart_for_session: okData(false),
        attach_cart_session: okData(true),
      });
      const stripe = fakeStripe({
        'GET /v1/checkout/sessions/cs_test_1': { body: { status, url: 'https://x' } },
        'POST /v1/checkout/sessions/cs_test_1/expire': { body: { status: 'expired' } },
        ...sessionCreated,
      });
      const response = await handleCreateCartCheckout(
        post(body({ method: 'oxxo' })),
        deps(db.rpc, stripe.fetch),
      );
      expect((await readJson(response)).status, status).toBe('open');
      expect(db.calls.map((c) => c.name)).toEqual([
        'open_course_checkout',
        'close_cart_for_session',
        'open_course_checkout',
        'attach_cart_session',
      ]);
    }
  });

  it('si la base falla al cerrar la compra contesta 502 y no abre otra', async () => {
    const db = fakeRpc({
      open_course_checkout: opened({ existing: true, checkout_session_id: 'cs_test_1' }),
      close_cart_for_session: dbError,
    });
    const stripe = fakeStripe({
      'GET /v1/checkout/sessions/cs_test_1': { body: { status: 'expired' } },
    });
    const response = await handleCreateCartCheckout(post(body()), deps(db.rpc, stripe.fetch));
    expect(response.status).toBe(502);
    expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout', 'close_cart_for_session']);
  });

  it('una ficha ya emitida no se cierra y responde pago pendiente', async () => {
    const db = fakeRpc({
      open_course_checkout: opened({
        existing: true,
        checkout_session_id: 'cs_test_1',
        method: 'oxxo',
      }),
    });
    const stripe = fakeStripe({
      'GET /v1/checkout/sessions/cs_test_1': {
        body: { status: 'complete', payment_status: 'unpaid', payment_intent: 'pi_1' },
      },
    });
    const response = await handleCreateCartCheckout(
      post(body({ method: 'card' })),
      deps(db.rpc, stripe.fetch),
    );
    expect(await readJson(response)).toEqual({
      status: 'pending_payment',
      checkoutId: CHECKOUT,
      method: 'oxxo',
    });
    expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
  });

  it('una falla de la base contesta 502 sin hablar con Stripe', async () => {
    const db = fakeRpc({ open_course_checkout: dbError });
    const stripe = fakeStripe({});
    const response = await handleCreateCartCheckout(post(body()), deps(db.rpc, stripe.fetch));
    expect(response.status).toBe(502);
    expect(stripe.calls).toHaveLength(0);
  });
});

describe('una compra que el cupón y los créditos dejan en 0', () => {
  const freeLines = lines.map((line) => ({
    ...line,
    credits_cents: line.amount_cents,
    amount_cents: 0,
  }));
  const free = (extra: Record<string, unknown> = {}) =>
    opened({ status: 'paid', amount_cents: 0, lines: freeLines, ...extra });
  const freeBody = (extra: Record<string, unknown> = {}) =>
    post(body({ useCredits: true, expectedTotalCents: 0, ...extra }));

  it('contesta paid sin hablar con ninguna pasarela, y no pide sus llaves', async () => {
    for (const method of ['card', 'mercadopago']) {
      const db = fakeRpc({ open_course_checkout: free({ method }) });
      const stripe = fakeStripe({});
      const response = await handleCreateCartCheckout(freeBody({ method }), {
        ...deps(db.rpc, stripe.fetch),
        env: { APP_URL: APP },
      });
      expect(response.status).toBe(200);
      expect(await readJson(response)).toEqual({ status: 'paid', checkoutId: CHECKOUT });
      expect(db.calls).toHaveLength(1);
      expect(db.calls[0]?.args).toMatchObject({
        p_coupon: 'BIENVENIDA',
        p_expected_cents: 0,
        p_use_credits: true,
      });
      expect(stripe.calls).toHaveLength(0);
    }
  });

  it('la repetición de un clic recibe la misma compra', async () => {
    const db = fakeRpc({ open_course_checkout: free({ existing: true }) });
    const response = await handleCreateCartCheckout(freeBody(), deps(db.rpc, fakeStripe({}).fetch));
    expect(await readJson(response)).toEqual({ status: 'paid', checkoutId: CHECKOUT });
  });

  it('si la base no llega a 0 contesta el total vigente y no abre nada', async () => {
    const db = fakeRpc({
      open_course_checkout: okData({ ok: false, reason: 'price_changed', amount_cents: 9000 }),
    });
    const stripe = fakeStripe({});
    const response = await handleCreateCartCheckout(freeBody(), deps(db.rpc, stripe.fetch));
    expect(response.status).toBe(409);
    expect(await readJson(response)).toEqual({ error: 'price_changed', amountCents: 9000 });
    expect(stripe.calls).toHaveLength(0);
  });

  it('un 0 sin pagar, o un renglón en 0 dentro de una compra con cobro, no se da por bueno', async () => {
    for (const reply of [
      free({ status: 'pending' }),
      free({ status: undefined }),
      opened({ amount_cents: 27000, lines: [freeLines[0], lines[1]] }),
    ]) {
      const stripe = fakeStripe({});
      const response = await handleCreateCartCheckout(
        freeBody(),
        deps(fakeRpc({ open_course_checkout: reply }).rpc, stripe.fetch),
      );
      expect(response.status).toBe(502);
      expect(stripe.calls).toHaveLength(0);
    }
  });
});

describe('botones de Apple Pay y Google Pay del carrito (ui wallet)', () => {
  const walletCreated = {
    'POST /v1/checkout/sessions': {
      body: {
        id: 'cs_test_w',
        url: null,
        client_secret: 'cs_test_w_secret_x',
        amount_total: 36000,
        expires_at: 1797000000,
      },
    },
  };

  it('la sesión es la de tarjeta con ui_mode elements, return_url y sin custom_text ni success_url', () => {
    const params = cartSessionParams({
      appUrl: APP,
      userId: USER,
      customerId: 'cus_1',
      checkoutId: CHECKOUT,
      method: 'card',
      lines: [
        {
          orderId: O1,
          productId: P1,
          title: 'Mediastino',
          amountCents: 9000,
          discountCents: 0,
          creditsCents: 0,
        },
      ],
      couponCode: null,
      oxxoExpiresDays: 3,
      nowMs: Date.parse('2026-12-10T10:00:00Z'),
      wallet: true,
    });
    expect(params.get('ui_mode')).toBe('elements');
    expect(params.get('return_url')).toContain(CHECKOUT);
    expect(params.get('success_url')).toBeNull();
    expect(params.get('cancel_url')).toBeNull();
    expect(params.get('custom_text[submit][message]')).toBeNull();
    expect(params.get('allowed_payment_method_types[0]')).toBe('card');
    expect(params.get('metadata[mode]')).toBe('course_cart');
  });

  it('contesta el secreto de la sesión en lugar de una dirección', async () => {
    const db = fakeRpc({ open_course_checkout: opened(), attach_cart_session: okData(true) });
    const stripe = fakeStripe(walletCreated);
    const response = await handleCreateCartCheckout(
      post(body({ ui: 'wallet' })),
      deps(db.rpc, stripe.fetch),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await readJson(response)).toEqual({
      status: 'wallet',
      checkoutId: CHECKOUT,
      clientSecret: 'cs_test_w_secret_x',
    });
    expect(new URLSearchParams(stripe.calls[0]?.body).get('ui_mode')).toBe('elements');
  });

  it('solo con tarjeta. Con OXXO o un ui desconocido contesta 400 sin llamar a la base', async () => {
    for (const extra of [{ ui: 'wallet', method: 'oxxo' }, { ui: 'otro' }]) {
      const db = fakeRpc({});
      const response = await handleCreateCartCheckout(
        post(body(extra)),
        deps(db.rpc, fakeStripe({}).fetch),
      );
      expect(response.status).toBe(400);
      expect(db.calls).toHaveLength(0);
    }
  });

  it('una sesión de la página de Stripe abierta se vence y se abre la de los botones', async () => {
    const db = fakeRpc({
      open_course_checkout: [
        opened({ existing: true, checkout_session_id: 'cs_test_1' }),
        opened(),
      ],
      close_cart_for_session: okData(true),
      attach_cart_session: okData(true),
    });
    const stripe = fakeStripe({
      'GET /v1/checkout/sessions/cs_test_1': {
        body: { status: 'open', url: 'https://checkout.stripe.com/c/1', ui_mode: 'hosted' },
      },
      'POST /v1/checkout/sessions/cs_test_1/expire': { body: { status: 'expired' } },
      ...walletCreated,
    });
    const response = await handleCreateCartCheckout(
      post(body({ ui: 'wallet' })),
      deps(db.rpc, stripe.fetch),
    );
    expect((await readJson(response)).status).toBe('wallet');
  });

  it('una sesión de botones abierta se reusa con su secreto', async () => {
    const db = fakeRpc({
      open_course_checkout: opened({ existing: true, checkout_session_id: 'cs_test_w' }),
    });
    const stripe = fakeStripe({
      'GET /v1/checkout/sessions/cs_test_w': {
        body: {
          status: 'open',
          url: null,
          ui_mode: 'elements',
          client_secret: 'cs_test_w_secret_x',
        },
      },
    });
    const response = await handleCreateCartCheckout(
      post(body({ ui: 'wallet' })),
      deps(db.rpc, stripe.fetch),
    );
    expect(await readJson(response)).toEqual({
      status: 'wallet',
      checkoutId: CHECKOUT,
      clientSecret: 'cs_test_w_secret_x',
    });
    expect(stripe.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('si después elige Mercado Pago, la sesión de los botones sin pagar se vence y se intenta otra vez', async () => {
    const db = fakeRpc({
      open_course_checkout: [
        okData({ ok: false, reason: 'pending_overlap' }),
        opened({ existing: true, checkout_session_id: 'cs_test_w' }),
        okData({ ok: false, reason: 'already_owned', product_id: P1 }),
      ],
      close_cart_for_session: okData(true),
    });
    const stripe = fakeStripe({
      'GET /v1/checkout/sessions/cs_test_w': { body: { status: 'open', ui_mode: 'elements' } },
      'POST /v1/checkout/sessions/cs_test_w/expire': { body: { status: 'expired' } },
    });
    const withMp = deps(db.rpc, stripe.fetch);
    withMp.env = { ...ENV, MERCADOPAGO_ACCESS_TOKEN: 'mp_falso' };
    const response = await handleCreateCartCheckout(post(body({ method: 'mercadopago' })), withMp);
    expect(db.calls.map((c) => [c.name, c.args.p_method ?? c.args.p_status])).toEqual([
      ['open_course_checkout', 'mercadopago'],
      ['open_course_checkout', 'card'],
      ['close_cart_for_session', 'canceled'],
      ['open_course_checkout', 'mercadopago'],
    ]);
    expect(response.status).toBe(409);
  });

  it('release vence la sesión de botones de la compra anterior antes de abrir la nueva', async () => {
    const db = fakeRpc({
      open_course_checkout: [
        opened({ existing: true, checkout_session_id: 'cs_test_old' }),
        opened(),
      ],
      close_cart_for_session: okData(true),
      attach_cart_session: okData(true),
    });
    const stripe = fakeStripe({
      'GET /v1/checkout/sessions/cs_test_old': { body: { status: 'open', ui_mode: 'elements' } },
      'POST /v1/checkout/sessions/cs_test_old/expire': { body: { status: 'expired' } },
      ...walletCreated,
    });
    const release = { productIds: [P1], couponCode: null, expectedTotalCents: 9000 };
    const response = await handleCreateCartCheckout(
      post(body({ ui: 'wallet', release })),
      deps(db.rpc, stripe.fetch),
    );
    expect((await readJson(response)).status).toBe('wallet');
    expect(db.calls[0]?.args).toMatchObject({
      p_products: [P1],
      p_method: 'card',
      p_expected_cents: 9000,
    });
    expect(db.calls[1]).toMatchObject({
      name: 'close_cart_for_session',
      args: { p_session: 'cs_test_old' },
    });
  });

  it('un release mal formado hace inválida la petición', async () => {
    const db = fakeRpc({});
    const response = await handleCreateCartCheckout(
      post(body({ release: { productIds: ['x'], expectedTotalCents: 1 } })),
      deps(db.rpc, fakeStripe({}).fetch),
    );
    expect(response.status).toBe(400);
  });

  it('si abrió Mercado Pago y regresa a los botones, la order sin pago se cancela y se abre la de Stripe', async () => {
    const ORD = 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3';
    const db = fakeRpc({
      open_course_checkout: [
        okData({ ok: false, reason: 'pending_overlap' }),
        opened({ existing: true, method: 'mercadopago', checkout_session_id: ORD }),
        opened(),
      ],
      close_cart_for_session: okData(true),
      attach_cart_session: okData(true),
    });
    const net = fakeStripe({
      [`GET /v1/orders/${ORD}`]: { body: { id: ORD, status: 'created' } },
      [`POST /v1/orders/${ORD}/cancel`]: { body: { id: ORD, status: 'canceled' } },
      ...walletCreated,
    });
    const withMp = deps(db.rpc, net.fetch);
    withMp.env = { ...ENV, MERCADOPAGO_ACCESS_TOKEN: 'mp_falso' };
    const response = await handleCreateCartCheckout(post(body({ ui: 'wallet' })), withMp);
    expect((await readJson(response)).status).toBe('wallet');
    expect(db.calls.map((c) => [c.name, c.args.p_method ?? c.args.p_status])).toEqual([
      ['open_course_checkout', 'card'],
      ['open_course_checkout', 'mercadopago'],
      ['close_cart_for_session', 'canceled'],
      ['open_course_checkout', 'card'],
      ['attach_cart_session', undefined],
    ]);
    expect(
      net.calls.some((c) => c.method === 'POST' && c.path === `/v1/orders/${ORD}/cancel`),
    ).toBe(true);
  });

  it('si Mercado Pago ya tiene un pago en espera, los botones contestan pago pendiente sin cancelar nada', async () => {
    const ORD = 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3';
    const db = fakeRpc({
      open_course_checkout: [
        okData({ ok: false, reason: 'pending_overlap' }),
        opened({ existing: true, method: 'mercadopago', checkout_session_id: ORD }),
      ],
    });
    const net = fakeStripe({
      [`GET /v1/orders/${ORD}`]: {
        body: { id: ORD, status: 'action_required', status_detail: 'waiting_payment' },
      },
    });
    const withMp = deps(db.rpc, net.fetch);
    withMp.env = { ...ENV, MERCADOPAGO_ACCESS_TOKEN: 'mp_falso' };
    const response = await handleCreateCartCheckout(post(body({ ui: 'wallet' })), withMp);
    expect(response.status).toBe(409);
    expect((await readJson(response)).error).toBe('pending_overlap');
    expect(net.calls.some((c) => c.method !== 'GET')).toBe(false);
  });

  it('si la sesión de los botones ya se pagó, Mercado Pago sigue contestando pago pendiente', async () => {
    const db = fakeRpc({
      open_course_checkout: [
        okData({ ok: false, reason: 'pending_overlap' }),
        opened({ existing: true, checkout_session_id: 'cs_test_w' }),
      ],
    });
    const stripe = fakeStripe({
      'GET /v1/checkout/sessions/cs_test_w': { body: { status: 'complete', ui_mode: 'elements' } },
    });
    const withMp = deps(db.rpc, stripe.fetch);
    withMp.env = { ...ENV, MERCADOPAGO_ACCESS_TOKEN: 'mp_falso' };
    const response = await handleCreateCartCheckout(post(body({ method: 'mercadopago' })), withMp);
    expect(response.status).toBe(409);
    expect((await readJson(response)).error).toBe('pending_overlap');
    expect(stripe.calls.some((c) => c.method === 'POST')).toBe(false);
  });
});

describe('handleCartEvent', () => {
  const event = (type: string, object: Record<string, unknown>, id = 'evt_1') => ({
    id,
    type,
    created: 1797000000,
    data: { object },
  });
  const webhookDeps = (
    rpc: CourseCheckoutDeps['rpc'],
    stripe: typeof fetch = fakeStripe({}).fetch,
  ) => {
    const logLines: string[] = [];
    return {
      deps: { env: ENV, fetch: stripe, now: () => 0, log: (l: string) => logLines.push(l), rpc },
      logLines,
    };
  };
  const cartOfIntent = okData({
    checkout_id: CHECKOUT,
    status: 'paid',
    amount_cents: 36000,
    orders: [
      { order_id: O1, status: 'paid', amount_cents: 9000 },
      { order_id: O2, status: 'paid', amount_cents: 27000 },
    ],
  });
  const session = (extra: Record<string, unknown> = {}) => ({
    id: 'cs_test_1',
    payment_status: 'paid',
    payment_intent: 'pi_1',
    amount_total: 36000,
    currency: 'mxn',
    metadata: { mode: 'course_cart', checkout_id: CHECKOUT, method: 'card' },
    ...extra,
  });

  it('el pago liquida la compra entera con el monto y la moneda de Stripe', async () => {
    const db = fakeRpc({ settle_course_checkout: okData({ status: 'paid', orders: 2 }) });
    const response = await handleCartEvent(
      event('checkout.session.completed', session()),
      webhookDeps(db.rpc).deps,
    );
    expect(response?.status).toBe(200);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]?.name).toBe('settle_course_checkout');
    expect(db.calls[0]?.args).toMatchObject({
      p_checkout: CHECKOUT,
      p_payment_intent: 'pi_1',
      p_amount_cents: 36000,
      p_currency: 'mxn',
      p_event_id: 'evt_1',
    });
  });

  it('pagada con Apple Pay, anota la billetera después de liquidar para que Mis compras no diga Tarjeta', async () => {
    const db = fakeRpc({
      settle_course_checkout: okData({ status: 'paid', orders: 2 }),
      record_payment_wallet: okData(3),
    });
    const stripe = fakeStripe({
      'GET /v1/payment_intents/pi_1': {
        body: {
          id: 'pi_1',
          latest_charge: { payment_method_details: { card: { wallet: { type: 'apple_pay' } } } },
        },
      },
    });
    const response = await handleCartEvent(
      event('checkout.session.completed', session()),
      webhookDeps(db.rpc, stripe.fetch).deps,
    );
    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe('paid');
    expect(db.calls.map((c) => c.name)).toEqual([
      'settle_course_checkout',
      'record_payment_wallet',
    ]);
    expect(db.calls[1]?.args).toEqual({ p_payment_intent: 'pi_1', p_wallet: 'apple_pay' });
  });

  it('si no se puede anotar la billetera, el pago queda igual y Stripe no reintenta', async () => {
    const db = fakeRpc({
      settle_course_checkout: okData({ status: 'paid', orders: 2 }),
      record_payment_wallet: missingFunction,
    });
    const stripe = fakeStripe({
      'GET /v1/payment_intents/pi_1': {
        body: {
          latest_charge: { payment_method_details: { card: { wallet: { type: 'google_pay' } } } },
        },
      },
    });
    const { deps: d, logLines } = webhookDeps(db.rpc, stripe.fetch);
    const response = await handleCartEvent(event('checkout.session.completed', session()), d);
    expect(response?.status).toBe(200);
    expect(logLines).toContain('record_payment_wallet no existe todavía en la base');
    // Un pago que quedó como incidente no busca billetera
    const incident = fakeRpc({ settle_course_checkout: okData({ status: 'amount_mismatch' }) });
    const quiet = fakeStripe({});
    await handleCartEvent(
      event('checkout.session.completed', session()),
      webhookDeps(incident.rpc, quiet.fetch).deps,
    );
    expect(quiet.calls).toHaveLength(0);
  });

  it('un aviso de una orden suelta o sin relación no lo toca', async () => {
    const db = fakeRpc({});
    const { deps: d } = webhookDeps(db.rpc);
    expect(
      await handleCartEvent(
        event(
          'checkout.session.completed',
          session({ metadata: { mode: 'course', order_id: O1 } }),
        ),
        d,
      ),
    ).toBeNull();
    expect(await handleCartEvent(event('customer.created', { id: 'cus_1' }), d)).toBeNull();
    expect(db.calls).toHaveLength(0);
  });

  it('la ficha emitida liga la sesión y encola un correo, y vencida cierra por su sesión', async () => {
    let db = fakeRpc({
      attach_cart_session: okData(true),
      enqueue_cart_pending_email: okData(true),
    });
    let response = await handleCartEvent(
      event(
        'checkout.session.completed',
        session({
          payment_status: 'unpaid',
          created: 1797000000,
          metadata: { mode: 'course_cart', checkout_id: CHECKOUT, method: 'oxxo', oxxo_days: '3' },
        }),
      ),
      webhookDeps(db.rpc).deps,
    );
    expect(response?.status).toBe(200);
    expect(db.calls.map((c) => c.name)).toEqual([
      'attach_cart_session',
      'enqueue_cart_pending_email',
    ]);
    expect(db.calls[0]?.args.p_expires_at).not.toBeNull();

    db = fakeRpc({ close_cart_for_session: okData(true) });
    response = await handleCartEvent(
      event('checkout.session.expired', session({ payment_status: 'unpaid' })),
      webhookDeps(db.rpc).deps,
    );
    expect(response?.status).toBe(200);
    expect(db.calls[0]).toEqual({
      name: 'close_cart_for_session',
      args: { p_checkout: CHECKOUT, p_session: 'cs_test_1', p_status: 'expired' },
    });
  });

  it('una falla de la base contesta 500 para que Stripe reintente', async () => {
    const db = fakeRpc({ settle_course_checkout: dbError });
    const response = await handleCartEvent(
      event('checkout.session.completed', session()),
      webhookDeps(db.rpc).deps,
    );
    expect(response?.status).toBe(500);
  });

  it('el reembolso de una hija revierte solo esa hija', async () => {
    const db = fakeRpc({
      course_checkout_of_intent: cartOfIntent,
      reverse_course_order: okData({ status: 'refunded' }),
    });
    const response = await handleCartEvent(
      event('refund.created', {
        id: 're_1',
        status: 'succeeded',
        amount: 27000,
        payment_intent: 'pi_1',
        metadata: { mode: 'course_cart', order_id: O2, checkout_id: CHECKOUT },
      }),
      webhookDeps(db.rpc).deps,
    );
    expect(response?.status).toBe(200);
    expect(db.calls.map((c) => c.name)).toEqual([
      'course_checkout_of_intent',
      'reverse_course_order',
    ]);
    expect(db.calls[1]?.args).toMatchObject({
      p_order: O2,
      p_reason: 'refund',
      p_payment_intent: 'pi_1',
    });
  });

  it('un reembolso de una hija por menos de su monto, o hecho a mano sin orden, solo deja un incidente', async () => {
    let db = fakeRpc({ course_checkout_of_intent: cartOfIntent });
    await handleCartEvent(
      event('refund.updated', {
        id: 're_1',
        status: 'succeeded',
        amount: 5000,
        payment_intent: 'pi_1',
        metadata: { mode: 'course_cart', order_id: O2 },
      }),
      webhookDeps(db.rpc).deps,
    );
    expect(db.calls.map((c) => c.name)).toEqual([
      'course_checkout_of_intent',
      'record_order_incident',
    ]);
    expect(db.calls[1]?.args).toMatchObject({ p_order: O2, p_kind: 'partial_refund' });

    db = fakeRpc({ course_checkout_of_intent: cartOfIntent });
    await handleCartEvent(
      event('refund.created', {
        id: 're_2',
        status: 'succeeded',
        amount: 5000,
        payment_intent: 'pi_1',
      }),
      webhookDeps(db.rpc).deps,
    );
    expect(db.calls.map((c) => c.name)).toEqual([
      'course_checkout_of_intent',
      'record_order_incident',
    ]);
    expect(db.calls[1]?.args).toMatchObject({ p_order: O1, p_kind: 'partial_refund' });
  });

  it('un reembolso de una hija que falla regresa su solicitud', async () => {
    const db = fakeRpc({ course_checkout_of_intent: cartOfIntent });
    await handleCartEvent(
      event('refund.failed', {
        id: 're_1',
        status: 'failed',
        amount: 27000,
        payment_intent: 'pi_1',
        failure_reason: 'lost_or_stolen_card',
        metadata: { mode: 'course_cart', order_id: O2 },
      }),
      webhookDeps(db.rpc).deps,
    );
    expect(db.calls[1]).toEqual({
      name: 'record_course_refund_failure',
      args: { p_order: O2, p_refund: 're_1', p_status: 'failed', p_reason: 'lost_or_stolen_card' },
    });
  });

  it('el cobro devuelto por completo revierte toda la compra y uno parcial no hace nada', async () => {
    let db = fakeRpc({
      course_checkout_of_intent: cartOfIntent,
      reverse_course_checkout: okData({ status: 'reversed', revoked: 2 }),
    });
    await handleCartEvent(
      event('charge.refunded', {
        id: 'ch_1',
        payment_intent: 'pi_1',
        refunded: true,
        amount: 36000,
      }),
      webhookDeps(db.rpc).deps,
    );
    expect(db.calls[1]?.name).toBe('reverse_course_checkout');
    expect(db.calls[1]?.args).toMatchObject({ p_checkout: CHECKOUT, p_reason: 'refund' });

    db = fakeRpc({ course_checkout_of_intent: cartOfIntent });
    const partial = await handleCartEvent(
      event('charge.refunded', {
        id: 'ch_1',
        payment_intent: 'pi_1',
        refunded: false,
        amount_refunded: 27000,
      }),
      webhookDeps(db.rpc).deps,
    );
    expect(partial?.status).toBe(200);
    expect(db.calls.map((c) => c.name)).toEqual(['course_checkout_of_intent']);
  });

  it('un reembolso total que llega antes del aviso de pago revierte la compra por la metadata del cobro', async () => {
    const notExists: CourseRpcResult = { ok: false, status: 400, code: '22023' };
    const charge = {
      id: 'ch_1',
      payment_intent: 'pi_1',
      refunded: true,
      metadata: { mode: 'course_cart', checkout_id: CHECKOUT },
    };
    // La compra sigue pendiente y sin cobro guardado, así que no aparece por el cobro
    let db = fakeRpc({
      course_checkout_of_intent: okData(null),
      reverse_course_checkout: okData({ status: 'pending', revoked: 0, orders: 2 }),
    });
    let response = await handleCartEvent(
      event('charge.refunded', charge),
      webhookDeps(db.rpc).deps,
    );
    expect(response?.status).toBe(200);
    expect(db.calls.map((c) => c.name)).toEqual([
      'course_checkout_of_intent',
      'reverse_course_checkout',
    ]);
    expect(db.calls[1]?.args).toMatchObject({
      p_checkout: CHECKOUT,
      p_reason: 'refund',
      p_payment_intent: 'pi_1',
    });

    // Si la compra ya no existe (la cuenta se borró), solo se reversan las comisiones de ese cobro, como antes
    db = fakeRpc({ course_checkout_of_intent: okData(null), reverse_course_checkout: notExists });
    response = await handleCartEvent(event('charge.refunded', charge), webhookDeps(db.rpc).deps);
    expect(response?.status).toBe(200);
    expect(db.calls.map((c) => c.name)).toEqual([
      'course_checkout_of_intent',
      'reverse_course_checkout',
      'commission_reverse_by_intent',
    ]);

    // Uno parcial sin compra encontrada no revierte nada
    db = fakeRpc({ course_checkout_of_intent: okData(null) });
    response = await handleCartEvent(
      event('charge.refunded', { ...charge, refunded: false }),
      webhookDeps(db.rpc).deps,
    );
    expect(response?.status).toBe(200);
    expect(db.calls.map((c) => c.name)).toEqual(['course_checkout_of_intent']);
  });

  it('un cobro que no es de un carrito sigue su camino, también si la función aún no existe', async () => {
    let db = fakeRpc({});
    expect(
      await handleCartEvent(
        event('charge.refunded', { id: 'ch_1', payment_intent: 'pi_x', refunded: true }),
        webhookDeps(db.rpc).deps,
      ),
    ).toBeNull();
    db = fakeRpc({ course_checkout_of_intent: missingFunction });
    expect(
      await handleCartEvent(
        event('charge.dispute.created', { id: 'dp_1', payment_intent: 'pi_x' }),
        webhookDeps(db.rpc).deps,
      ),
    ).toBeNull();
  });

  it('un contracargo se anota en cada hija y perdido por el total revierte la compra', async () => {
    let db = fakeRpc({ course_checkout_of_intent: cartOfIntent });
    await handleCartEvent(
      event('charge.dispute.created', {
        id: 'dp_1',
        payment_intent: 'pi_1',
        status: 'needs_response',
      }),
      webhookDeps(db.rpc).deps,
    );
    expect(db.calls.map((c) => [c.name, c.args.p_order])).toEqual([
      ['course_checkout_of_intent', undefined],
      ['record_course_dispute', O1],
      ['record_course_dispute', O2],
    ]);

    db = fakeRpc({
      course_checkout_of_intent: cartOfIntent,
      reverse_course_checkout: okData({ status: 'reversed' }),
    });
    await handleCartEvent(
      event('charge.dispute.closed', {
        id: 'dp_1',
        payment_intent: 'pi_1',
        status: 'lost',
        amount: 36000,
      }),
      webhookDeps(db.rpc).deps,
    );
    expect(db.calls.map((c) => c.name)).toEqual([
      'course_checkout_of_intent',
      'record_course_dispute',
      'record_course_dispute',
      'reverse_course_checkout',
    ]);
    expect(db.calls[3]?.args).toMatchObject({ p_checkout: CHECKOUT, p_reason: 'chargeback' });

    db = fakeRpc({ course_checkout_of_intent: cartOfIntent });
    await handleCartEvent(
      event('charge.dispute.closed', {
        id: 'dp_1',
        payment_intent: 'pi_1',
        status: 'lost',
        amount: 9000,
      }),
      webhookDeps(db.rpc).deps,
    );
    expect(db.calls.map((c) => c.name)).toEqual([
      'course_checkout_of_intent',
      'record_course_dispute',
      'record_course_dispute',
      'record_order_incident',
    ]);
    expect(db.calls[1]?.args.p_kind).toBe('partial_lost');
  });

  it('con un curso ya devuelto, perder el contracargo por lo que quedaba revierte la compra', async () => {
    const afterRefund = okData({
      checkout_id: CHECKOUT,
      status: 'paid',
      amount_cents: 36000,
      orders: [
        { order_id: O1, status: 'refunded', amount_cents: 9000 },
        { order_id: O2, status: 'paid', amount_cents: 27000 },
      ],
    });
    let db = fakeRpc({
      course_checkout_of_intent: afterRefund,
      reverse_course_checkout: okData({ status: 'reversed' }),
    });
    await handleCartEvent(
      event('charge.dispute.closed', {
        id: 'dp_2',
        payment_intent: 'pi_1',
        status: 'lost',
        amount: 27000,
      }),
      webhookDeps(db.rpc).deps,
    );
    expect(db.calls.map((c) => c.name)).toEqual([
      'course_checkout_of_intent',
      'record_course_dispute',
      'record_course_dispute',
      'reverse_course_checkout',
    ]);
    expect(db.calls[1]?.args.p_kind).toBe('lost');

    // Menos de lo que quedaba sigue siendo parcial y no cambia el acceso
    db = fakeRpc({ course_checkout_of_intent: afterRefund });
    await handleCartEvent(
      event('charge.dispute.closed', {
        id: 'dp_3',
        payment_intent: 'pi_1',
        status: 'lost',
        amount: 10000,
      }),
      webhookDeps(db.rpc).deps,
    );
    expect(db.calls.map((c) => c.name)).toEqual([
      'course_checkout_of_intent',
      'record_course_dispute',
      'record_course_dispute',
      'record_order_incident',
    ]);

    // Y devolver a mano el resto ya no deja un incidente de reembolso parcial, lo atiende charge.refunded
    db = fakeRpc({ course_checkout_of_intent: afterRefund });
    await handleCartEvent(
      event('refund.created', {
        id: 're_9',
        payment_intent: 'pi_1',
        status: 'succeeded',
        amount: 27000,
      }),
      webhookDeps(db.rpc).deps,
    );
    expect(db.calls.map((c) => c.name)).toEqual(['course_checkout_of_intent']);
  });
});

describe('la página de Stripe cerrada', () => {
  const { COURSE_STRIPE_HOSTED: _open, ...CLOSED } = ENV;

  it('tarjeta, OXXO y SPEI de Stripe contestan 503 sin tocar la base', async () => {
    for (const method of ['card', 'oxxo', 'spei']) {
      const db = fakeRpc({});
      const stripe = fakeStripe({});
      const closed = deps(db.rpc, stripe.fetch);
      closed.env = CLOSED;
      const response = await handleCreateCartCheckout(post(body({ method })), closed);
      expect(response.status).toBe(503);
      expect(await readJson(response)).toEqual({ error: 'not_configured' });
      expect(db.calls).toHaveLength(0);
      expect(stripe.calls).toHaveLength(0);
    }
  });

  it('los botones de Apple Pay y Google Pay siguen abriendo su sesión', async () => {
    const db = fakeRpc({ open_course_checkout: opened(), attach_cart_session: okData(true) });
    const stripe = fakeStripe({
      'POST /v1/checkout/sessions': {
        body: { id: 'cs_test_w', client_secret: 'cs_test_w_secret_x', amount_total: 36000 },
      },
    });
    const closed = deps(db.rpc, stripe.fetch);
    closed.env = CLOSED;
    const response = await handleCreateCartCheckout(post(body({ ui: 'wallet' })), closed);
    expect((await readJson(response)).status).toBe('wallet');
  });
});

// El alumno abre el pago, regresa y cambia su carrito, su cupón o su forma de pago. La base dice cuál compra estorba
// (20270201000001_replace_pending_checkout.sql) y la función la cancela en su pasarela antes de cerrarla
describe('reemplazar la compra en espera que estorba', () => {
  const OLD = '55555555-5555-4555-8555-555555555555';
  const ORDER = '66666666-6666-4666-8666-666666666666';
  const ORD = 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3';
  const blockedBy = (blocking: Record<string, unknown>, reason = 'pending_overlap') =>
    okData({ ok: false, reason, amount_cents: 40000, blocking });
  const mpOld = {
    checkout_id: OLD,
    order_id: null,
    session_id: ORD,
    provider: 'mercadopago',
    method: 'mercadopago',
  };
  const stripeOld = (extra: Record<string, unknown> = {}) => ({
    checkout_id: OLD,
    order_id: null,
    session_id: 'cs_test_old',
    provider: 'stripe',
    method: 'card',
    ...extra,
  });
  const created = {
    'POST /v1/checkout/sessions': {
      body: { id: 'cs_test_new', client_secret: 'cs_test_new_secret_x', amount_total: 36000 },
    },
  };
  const run = async (
    db: ReturnType<typeof fakeRpc>,
    net: ReturnType<typeof fakeStripe>,
    extra: Record<string, unknown> = {},
  ) => {
    const both = deps(db.rpc, net.fetch);
    both.env = { ...ENV, MERCADOPAGO_ACCESS_TOKEN: 'mp_falso' };
    const response = await handleCreateCartCheckout(post(body({ ui: 'wallet', ...extra })), both);
    return { status: response.status, body: await readJson(response), log: both.lines.join(' ') };
  };
  const names = (db: ReturnType<typeof fakeRpc>) => db.calls.map((c) => c.name);

  it('una order de Mercado Pago sin pago se cancela allá, se cierra aquí y la compra nueva abre', async () => {
    for (const reason of ['pending_overlap', 'price_changed']) {
      const db = fakeRpc({
        open_course_checkout: [blockedBy(mpOld, reason), opened()],
        close_cart_for_session: okData(true),
        attach_cart_session: okData(true),
      });
      const net = fakeStripe({
        [`GET /v1/orders/${ORD}`]: { body: { id: ORD, status: 'created' } },
        [`POST /v1/orders/${ORD}/cancel`]: { body: { id: ORD, status: 'canceled' } },
        ...created,
      });
      const result = await run(db, net);
      expect(result.body.status, reason).toBe('wallet');
      expect(names(db)).toEqual([
        'open_course_checkout',
        'close_cart_for_session',
        'open_course_checkout',
        'attach_cart_session',
      ]);
      expect(db.calls[1]?.args).toEqual({
        p_checkout: OLD,
        p_session: ORD,
        p_status: 'canceled',
      });
    }
  });

  it('una order fallida que estorba se cancela allá antes de cerrarla, y si no se pudo no se cierra', async () => {
    for (const [cancelStatus, opens] of [
      [200, true],
      [400, true],
      [500, false],
    ] as const) {
      const db = fakeRpc({
        open_course_checkout: [blockedBy(mpOld), opened()],
        close_cart_for_session: okData(true),
        attach_cart_session: okData(true),
      });
      const net = fakeStripe({
        [`GET /v1/orders/${ORD}`]: { body: { id: ORD, status: 'failed' } },
        [`POST /v1/orders/${ORD}/cancel`]: { status: cancelStatus, body: { id: ORD } },
        ...created,
      });
      const result = await run(db, net);
      expect(result.status, String(cancelStatus)).toBe(opens ? 200 : 502);
      expect(net.calls.some((c) => c.path === `/v1/orders/${ORD}/cancel`)).toBe(true);
      expect(names(db).includes('close_cart_for_session')).toBe(opens);
    }
  });

  it('si la order se paga justo al cancelarla no se cierra nada y se dice que hay un pago', async () => {
    const db = fakeRpc({ open_course_checkout: blockedBy(mpOld) });
    let reads = 0;
    const net = fakeStripe({});
    const calls: string[] = [];
    const paidMeanwhile = ((input: unknown, init?: { method?: string }) => {
      const path = new URL(String(input)).pathname;
      calls.push(`${init?.method ?? 'GET'} ${path}`);
      if (path.endsWith('/cancel')) return Promise.resolve(new Response('{}', { status: 409 }));
      reads += 1;
      const status = reads === 1 ? 'created' : 'processed';
      return Promise.resolve(new Response(JSON.stringify({ id: ORD, status })));
    }) as unknown as typeof fetch;
    const result = await run(db, { ...net, fetch: paidMeanwhile });
    expect(result.status).toBe(409);
    expect(result.body).toEqual({ error: 'pending_overlap', checkoutId: OLD });
    expect(names(db)).toEqual(['open_course_checkout']);
  });

  it('una ficha por pagar no se cancela sola. Con el sí del alumno se cancela y se sigue', async () => {
    const order = {
      [`GET /v1/orders/${ORD}`]: {
        body: { id: ORD, status: 'action_required', status_detail: 'waiting_payment' },
      },
      [`POST /v1/orders/${ORD}/cancel`]: { body: { id: ORD, status: 'canceled' } },
      ...created,
    };
    for (const extra of [{}, { discardCheckoutId: CHECKOUT }]) {
      const db = fakeRpc({ open_course_checkout: blockedBy(mpOld) });
      const net = fakeStripe(order);
      const result = await run(db, net, extra);
      expect(result.status).toBe(409);
      expect(result.body).toEqual({ error: 'pending_overlap', checkoutId: OLD, voucher: true });
      expect(net.calls.every((c) => c.method === 'GET')).toBe(true);
      expect(names(db)).toEqual(['open_course_checkout']);
    }
    const db = fakeRpc({
      open_course_checkout: [blockedBy(mpOld), opened()],
      close_cart_for_session: okData(true),
      attach_cart_session: okData(true),
    });
    const net = fakeStripe(order);
    const result = await run(db, net, { discardCheckoutId: OLD });
    expect(result.body.status).toBe('wallet');
    expect(net.calls.some((c) => c.path === `/v1/orders/${ORD}/cancel`)).toBe(true);
  });

  it('una sesión de Stripe abierta se vence, y una ya vencida solo se cierra', async () => {
    for (const [before, closedAs] of [
      ['open', 'canceled'],
      ['expired', 'expired'],
    ] as const) {
      const db = fakeRpc({
        open_course_checkout: [blockedBy(stripeOld()), opened()],
        close_cart_for_session: okData(true),
        attach_cart_session: okData(true),
      });
      const net = fakeStripe({
        'GET /v1/checkout/sessions/cs_test_old': { body: { status: before } },
        'POST /v1/checkout/sessions/cs_test_old/expire': { body: { status: 'expired' } },
        ...created,
      });
      const result = await run(db, net);
      expect(result.body.status).toBe('wallet');
      expect(db.calls[1]?.args).toMatchObject({ p_session: 'cs_test_old', p_status: closedAs });
    }
  });

  it('una sesión de Stripe pagada cuyo aviso no ha llegado no se toca', async () => {
    const db = fakeRpc({ open_course_checkout: blockedBy(stripeOld()) });
    const net = fakeStripe({
      'GET /v1/checkout/sessions/cs_test_old': {
        body: { status: 'complete', payment_status: 'paid' },
      },
    });
    const result = await run(db, net);
    expect(result.body).toEqual({ error: 'pending_overlap', checkoutId: OLD });
    expect(names(db)).toEqual(['open_course_checkout']);
  });

  it('una orden suelta de antes se cierra con su propia función', async () => {
    const db = fakeRpc({
      open_course_checkout: [
        blockedBy(stripeOld({ checkout_id: null, order_id: ORDER })),
        opened(),
      ],
      close_course_order_for_session: okData(true),
      attach_cart_session: okData(true),
    });
    const net = fakeStripe({
      'GET /v1/checkout/sessions/cs_test_old': { body: { status: 'expired' } },
      ...created,
    });
    expect((await run(db, net)).body.status).toBe('wallet');
    expect(db.calls[1]).toEqual({
      name: 'close_course_order_for_session',
      args: { p_order: ORDER, p_session: 'cs_test_old', p_status: 'expired' },
    });
  });

  it('si la pasarela no contesta no se cierra nada y se puede volver a intentar', async () => {
    for (const blocking of [mpOld, stripeOld()]) {
      const db = fakeRpc({ open_course_checkout: blockedBy(blocking) });
      const result = await run(db, fakeStripe({}));
      expect(result.status).toBe(502);
      expect(names(db)).toEqual(['open_course_checkout']);
      expect(JSON.stringify(result.body)).not.toContain('cs_test_old');
    }
  });

  it('la misma compra no se libera dos veces, para no encadenarse', async () => {
    const db = fakeRpc({
      open_course_checkout: blockedBy(stripeOld()),
      close_cart_for_session: okData(false),
    });
    const net = fakeStripe({
      'GET /v1/checkout/sessions/cs_test_old': { body: { status: 'expired' } },
    });
    const result = await run(db, net);
    expect(result.status).toBe(409);
    expect(names(db).filter((n) => n === 'close_cart_for_session').length).toBe(1);
  });

  it('un discardCheckoutId mal formado hace inválida la petición', async () => {
    const db = fakeRpc({});
    expect((await run(db, fakeStripe({}), { discardCheckoutId: 'x' })).status).toBe(400);
    expect(db.calls).toHaveLength(0);
  });
});
