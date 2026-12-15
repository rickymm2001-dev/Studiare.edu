import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type {
  AuthenticatedUser,
  ChargeNotice,
  CheckoutContext,
  FunctionEnv,
  MercadoPagoWebhookDeps,
} from './billingTypes.ts';
import { cartResultUrl, handleCreateCartCheckout } from './courseCart.ts';
import {
  cartCheckoutOfPayment,
  isCartPayment,
  mercadoPagoDate,
  preferenceTotalCents,
} from './courseCartMercadoPago.ts';
import type { CourseCheckoutDeps, CourseRpc, CourseRpcResult } from './courseCheckout.ts';
import { handleMercadoPagoWebhook } from './mercadopago.ts';

// Montos de prueba. No son precios reales
const USER = '11111111-1111-4111-8111-111111111111';
const P1 = '22222222-2222-4222-8222-222222222221';
const P2 = '22222222-2222-4222-8222-222222222222';
const CHECKOUT = '44444444-4444-4444-8444-444444444444';
const CHECKOUT_2 = '44444444-4444-4444-8444-444444444445';
const O1 = '33333333-3333-4333-8333-333333333331';
const O2 = '33333333-3333-4333-8333-333333333332';
const APP = 'https://app.ejemplo.mx';
const TOKEN = 'token-de-prueba-mp';
const SECRET = 'secreto-de-prueba-mp';
const NOW = Date.parse('2026-12-10T10:00:00.000Z');
const MINUTE = 60_000;
const PREF = '123456789-0a1b2c3d-4e5f-6789-abcd-ef0123456789';
const PREF_2 = '123456789-ffff0000-1111-2222-3333-444455556666';
const INIT = `https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=${PREF}`;
const INIT_2 = `https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=${PREF_2}`;
const API = 'https://api.mercadopago.com';
// Sin llave de Stripe. Mercado Pago no la necesita
const ENV: FunctionEnv = {
  MERCADOPAGO_ACCESS_TOKEN: TOKEN,
  MERCADOPAGO_WEBHOOK_SECRET: SECRET,
  APP_URL: APP,
};

const search = (checkoutId = CHECKOUT) =>
  `/v1/payments/search?external_reference=cart%3A${checkoutId}&sort=date_created&criteria=desc`;

// ---------------------------------------------------------------------------------------------
// La base y Mercado Pago de mentira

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
  const rpc: CourseRpc = (name, args) => {
    calls.push({ name, args });
    const list = queue.get(name);
    if (!list) return Promise.resolve({ ok: true, data: null });
    const next = list.length > 1 ? list.shift() : list[0];
    return Promise.resolve(next ?? { ok: true, data: null });
  };
  return { rpc, calls };
}

const okData = (data: unknown): CourseRpcResult => ({ ok: true, data });
const dbError: CourseRpcResult = { ok: false, status: 500, code: 'XX000' };
const notFound: CourseRpcResult = { ok: false, status: 400, code: '22023' };

type Route = Record<string, unknown> | number | Error;

interface MpCall {
  method: string;
  path: string;
  auth: string | null;
  idempotency: string | null;
  body: Record<string, unknown> | null;
}

/** Cada ruta contesta un objeto, un estado de error o un fallo de red. Con una lista, uno por llamada */
function fakeMercadoPago(routes: Record<string, Route | Route[]>) {
  const calls: MpCall[] = [];
  const queue = new Map(
    Object.entries(routes).map(([key, value]) => [
      key,
      Array.isArray(value) ? [...value] : [value],
    ]),
  );
  const fetchImpl = ((input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? 'GET';
    const path = url.replace(API, '');
    const headers = new Headers(init?.headers);
    const raw = typeof init?.body === 'string' ? init.body : '';
    calls.push({
      method,
      path,
      auth: headers.get('authorization'),
      idempotency: headers.get('x-idempotency-key'),
      body: raw === '' ? null : (JSON.parse(raw) as Record<string, unknown>),
    });
    const list = queue.get(`${method} ${path}`);
    const route = list && list.length > 1 ? list.shift() : list?.[0];
    if (route === undefined) return Promise.resolve(new Response('{}', { status: 404 }));
    if (route instanceof Error) return Promise.reject(route);
    if (typeof route === 'number') return Promise.resolve(new Response('{}', { status: route }));
    return Promise.resolve(new Response(JSON.stringify(route)));
  }) as typeof fetch;
  return { fetch: fetchImpl, calls };
}

// ---------------------------------------------------------------------------------------------
// Crear el pago

const lines = [
  {
    order_id: O1,
    product_id: P1,
    title: 'Mediastino',
    list_cents: 10050,
    discount_cents: 1000,
    amount_cents: 9050,
  },
  {
    order_id: O2,
    product_id: P2,
    title: 'Corazón',
    list_cents: 29950,
    discount_cents: 3000,
    amount_cents: 26950,
  },
];

const opened = (extra: Record<string, unknown> = {}) =>
  okData({
    ok: true,
    existing: false,
    checkout_id: CHECKOUT,
    checkout_session_id: null,
    method: 'mercadopago',
    amount_cents: 36000,
    coupon_code: 'BIENVENIDA',
    lines,
    ...extra,
  });

const withPreference = (extra: Record<string, unknown> = {}) =>
  opened({ existing: true, checkout_session_id: PREF, ...extra });

/** Lo que contesta Mercado Pago al crear la preferencia de la compra */
const created = (extra: Record<string, unknown> = {}) => ({
  id: PREF,
  init_point: INIT,
  sandbox_init_point: 'https://sandbox.mercadopago.com.mx/checkout/v1/redirect',
  external_reference: `cart:${CHECKOUT}`,
  items: [
    { id: P1, title: 'Mediastino', quantity: 1, currency_id: 'MXN', unit_price: 90.5 },
    { id: P2, title: 'Corazón', quantity: 1, currency_id: 'MXN', unit_price: 269.5 },
  ],
  expires: true,
  expiration_date_from: mercadoPagoDate(NOW),
  expiration_date_to: mercadoPagoDate(NOW + 60 * MINUTE),
  ...extra,
});

/** La preferencia como la devuelve GET /checkout/preferences/{id}, con lo que le queda abierta */
const preference = (minutesLeft: number) => ({
  id: PREF,
  init_point: INIT,
  expires: true,
  expiration_date_to: mercadoPagoDate(NOW + minutesLeft * MINUTE),
});

const cartPaymentRow = (id: number, status: string, checkoutId = CHECKOUT) => ({
  id,
  status,
  external_reference: `cart:${checkoutId}`,
});

function checkoutDeps(
  rpc: CourseRpc,
  fetchImpl: typeof fetch,
  env: FunctionEnv = ENV,
  user: AuthenticatedUser | null = { id: USER, email: 'alumno@ejemplo.mx' },
): CourseCheckoutDeps & { logLines: string[] } {
  const logLines: string[] = [];
  return {
    env,
    fetch: fetchImpl,
    now: () => NOW,
    log: (line) => logLines.push(line),
    authenticate: () => Promise.resolve(user),
    checkoutContext: () =>
      Promise.resolve({ customerId: null, oxxoExpiresDays: 3 } as unknown as CheckoutContext),
    linkCustomer: () => Promise.resolve(),
    rpc,
    logLines,
  };
}

const body = (extra: Record<string, unknown> = {}) => ({
  productIds: [P1, P2],
  method: 'mercadopago',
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

describe('ayudas de la preferencia del carrito', () => {
  it('las fechas van en hora de la Ciudad de México con su zona', () => {
    expect(mercadoPagoDate(NOW)).toBe('2026-12-10T04:00:00.000-06:00');
    expect(Date.parse(mercadoPagoDate(NOW))).toBe(NOW);
  });

  it('suma los renglones en centavos y no acepta otra moneda ni renglones ilegibles', () => {
    expect(preferenceTotalCents(created().items)).toBe(36000);
    expect(preferenceTotalCents([{ quantity: 1, currency_id: 'MXN', unit_price: 0.1 + 0.2 }])).toBe(
      30,
    );
    expect(preferenceTotalCents([{ quantity: 1, currency_id: 'USD', unit_price: 1 }])).toBeNull();
    expect(preferenceTotalCents([{ quantity: 1, currency_id: 'MXN' }])).toBeNull();
    expect(preferenceTotalCents([])).toBeNull();
  });

  it('reconoce la compra por la referencia o por la metadata', () => {
    expect(cartCheckoutOfPayment({ external_reference: `cart:${CHECKOUT}` })).toBe(CHECKOUT);
    expect(
      cartCheckoutOfPayment({ metadata: { mode: 'course_cart', checkout_id: CHECKOUT } }),
    ).toBe(CHECKOUT);
    expect(cartCheckoutOfPayment({ external_reference: `${USER}|monthly` })).toBeNull();
    expect(cartCheckoutOfPayment({ external_reference: 'cart:otra-cosa' })).toBeNull();
    // Una referencia cart: rara sigue siendo del carrito, para que nunca llegue a apply_charge
    expect(isCartPayment({ external_reference: 'cart:otra-cosa' })).toBe(true);
    expect(isCartPayment({ external_reference: `${USER}|monthly` })).toBe(false);
  });
});

describe('create-cart-checkout con Mercado Pago', () => {
  it('crea la preferencia con un renglón por curso, la referencia de la compra y sus vencimientos', async () => {
    const db = fakeRpc({ open_course_checkout: opened(), attach_cart_session: okData(true) });
    const mp = fakeMercadoPago({ 'POST /checkout/preferences': created() });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(response.status).toBe(200);
    expect(await readJson(response)).toEqual({ status: 'open', checkoutId: CHECKOUT, url: INIT });
    expect(db.calls[0]).toEqual({
      name: 'open_course_checkout',
      args: {
        p_user: USER,
        p_products: [P1, P2],
        p_method: 'mercadopago',
        p_coupon: 'BIENVENIDA',
        p_expected_cents: 36000,
      },
    });
    expect(mp.calls).toHaveLength(1);
    const [call] = mp.calls;
    expect(call?.method).toBe('POST');
    expect(call?.path).toBe('/checkout/preferences');
    expect(call?.auth).toBe(`Bearer ${TOKEN}`);
    // Sin llave de idempotencia. Las fechas cambian en cada intento y una preferencia que nadie recibió no estorba
    expect(call?.idempotency).toBeNull();
    expect(call?.body).toEqual({
      items: [
        { id: P1, title: 'Mediastino', quantity: 1, currency_id: 'MXN', unit_price: 90.5 },
        { id: P2, title: 'Corazón', quantity: 1, currency_id: 'MXN', unit_price: 269.5 },
      ],
      external_reference: `cart:${CHECKOUT}`,
      metadata: { checkout_id: CHECKOUT, user_id: USER, mode: 'course_cart' },
      back_urls: {
        success: cartResultUrl(APP, CHECKOUT),
        pending: cartResultUrl(APP, CHECKOUT),
        failure: cartResultUrl(APP, CHECKOUT, 'cancelado'),
      },
      auto_return: 'approved',
      statement_descriptor: 'STUDIARE',
      expires: true,
      expiration_date_from: '2026-12-10T04:00:00.000-06:00',
      expiration_date_to: '2026-12-10T05:00:00.000-06:00',
      date_of_expiration: '2026-12-13T04:00:00.000-06:00',
      binary_mode: false,
    });
    // Los avisos llegan por la dirección firmada del panel, nunca por una de la preferencia
    expect(call?.body).not.toHaveProperty('notification_url');
    expect(db.calls[1]).toEqual({
      name: 'attach_cart_session',
      args: { p_checkout: CHECKOUT, p_session: PREF, p_expires_at: '2026-12-10T11:00:00.000Z' },
    });
  });

  it('con la bandera apagada o sin el token contesta 503 not_configured', async () => {
    let db = fakeRpc({ open_course_checkout: okData({ ok: false, reason: 'not_configured' }) });
    const mp = fakeMercadoPago({});
    let response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(response.status).toBe(503);
    expect(await readJson(response)).toEqual({ error: 'not_configured' });
    expect(mp.calls).toHaveLength(0);

    db = fakeRpc({});
    response = await handleCreateCartCheckout(
      post(body()),
      checkoutDeps(db.rpc, mp.fetch, { ...ENV, MERCADOPAGO_ACCESS_TOKEN: undefined }),
    );
    expect(response.status).toBe(503);
    expect(db.calls).toHaveLength(0);

    // Las formas de pago de Stripe siguen pidiendo su llave, que este entorno no tiene
    response = await handleCreateCartCheckout(
      post(body({ method: 'card' })),
      checkoutDeps(db.rpc, mp.fetch),
    );
    expect(response.status).toBe(503);
    expect(db.calls).toHaveLength(0);
  });

  it('si Mercado Pago cobraría otro total o para otra compra, vence la preferencia y no la liga', async () => {
    for (const reply of [
      created({
        items: [{ id: P1, title: 'Mediastino', quantity: 1, currency_id: 'MXN', unit_price: 400 }],
      }),
      created({ external_reference: `cart:${CHECKOUT_2}` }),
    ]) {
      const db = fakeRpc({ open_course_checkout: opened(), attach_cart_session: okData(true) });
      const mp = fakeMercadoPago({
        'POST /checkout/preferences': reply,
        [`PUT /checkout/preferences/${PREF}`]: { id: PREF },
      });
      const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
      expect(response.status).toBe(502);
      expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
      expect(mp.calls[1]?.method).toBe('PUT');
      expect(mp.calls[1]?.path).toBe(`/checkout/preferences/${PREF}`);
      expect(mp.calls[1]?.body).toEqual({
        expires: true,
        expiration_date_to: '2026-12-10T04:00:00.000-06:00',
      });
    }
  });

  it('no manda una compra cuyos renglones no suman el total de la base', async () => {
    const db = fakeRpc({ open_course_checkout: opened({ amount_cents: 36001 }) });
    const mp = fakeMercadoPago({ 'POST /checkout/preferences': created() });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(response.status).toBe(502);
    expect(mp.calls).toHaveLength(0);
  });

  it('si la base no contesta al ligarla vence la preferencia y responde 502, aunque el vencimiento falle', async () => {
    for (const expireReply of [{ id: PREF }, 500, new TypeError('red')]) {
      const db = fakeRpc({ open_course_checkout: opened(), attach_cart_session: dbError });
      const mp = fakeMercadoPago({
        'POST /checkout/preferences': created(),
        [`PUT /checkout/preferences/${PREF}`]: expireReply,
      });
      const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
      expect(response.status).toBe(502);
      expect(mp.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
        'POST /checkout/preferences',
        `PUT /checkout/preferences/${PREF}`,
      ]);
      expect(mp.calls[1]?.body).toEqual({
        expires: true,
        expiration_date_to: '2026-12-10T04:00:00.000-06:00',
      });
      expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout', 'attach_cart_session']);
    }
  });

  it('si la compra ya no acepta la preferencia la vence y vuelve a leer la compra', async () => {
    const db = fakeRpc({
      open_course_checkout: [opened(), opened({ checkout_id: CHECKOUT_2 })],
      attach_cart_session: [okData(false), okData(true)],
    });
    const mp = fakeMercadoPago({
      'POST /checkout/preferences': [
        created(),
        created({ id: PREF_2, init_point: INIT_2, external_reference: `cart:${CHECKOUT_2}` }),
      ],
      [`PUT /checkout/preferences/${PREF}`]: { id: PREF },
    });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(await readJson(response)).toEqual({
      status: 'open',
      checkoutId: CHECKOUT_2,
      url: INIT_2,
    });
    expect(mp.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /checkout/preferences',
      `PUT /checkout/preferences/${PREF}`,
      'POST /checkout/preferences',
    ]);
    expect(db.calls.map((c) => c.name)).toEqual([
      'open_course_checkout',
      'attach_cart_session',
      'open_course_checkout',
      'attach_cart_session',
    ]);
  });

  it('una preferencia que sigue abierta y sin pagos vivos se reusa sin crear otra', async () => {
    const db = fakeRpc({ open_course_checkout: withPreference() });
    const mp = fakeMercadoPago({
      // Un pago rechazado no cuenta, y uno aprobado de otra compra tampoco
      [`GET ${search()}`]: {
        results: [cartPaymentRow(5, 'rejected'), cartPaymentRow(6, 'approved', CHECKOUT_2)],
      },
      [`GET /checkout/preferences/${PREF}`]: preference(30),
    });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(await readJson(response)).toEqual({ status: 'open', checkoutId: CHECKOUT, url: INIT });
    expect(mp.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      `GET ${search()}`,
      `GET /checkout/preferences/${PREF}`,
    ]);
    expect(mp.calls.every((c) => c.auth === `Bearer ${TOKEN}`)).toBe(true);
    expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
  });

  it('una preferencia vencida o con 2 minutos o menos se cierra por su sesión y se abre otra compra', async () => {
    for (const minutesLeft of [-60, 1.5]) {
      const db = fakeRpc({
        open_course_checkout: [withPreference(), opened({ checkout_id: CHECKOUT_2 })],
        close_cart_for_session: okData(true),
        attach_cart_session: okData(true),
      });
      const mp = fakeMercadoPago({
        [`GET ${search()}`]: { results: [cartPaymentRow(5, 'cancelled')] },
        [`GET /checkout/preferences/${PREF}`]: preference(minutesLeft),
        'POST /checkout/preferences': created({
          id: PREF_2,
          init_point: INIT_2,
          external_reference: `cart:${CHECKOUT_2}`,
        }),
      });
      const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
      expect(await readJson(response)).toEqual({
        status: 'open',
        checkoutId: CHECKOUT_2,
        url: INIT_2,
      });
      expect(db.calls.map((c) => c.name)).toEqual([
        'open_course_checkout',
        'close_cart_for_session',
        'open_course_checkout',
        'attach_cart_session',
      ]);
      expect(db.calls[1]?.args).toEqual({
        p_checkout: CHECKOUT,
        p_session: PREF,
        p_status: 'expired',
      });
    }
  });

  it('si la compra ya no se pudo cerrar contesta pago pendiente', async () => {
    const db = fakeRpc({
      open_course_checkout: withPreference(),
      close_cart_for_session: okData(false),
    });
    const mp = fakeMercadoPago({
      [`GET ${search()}`]: { results: [] },
      [`GET /checkout/preferences/${PREF}`]: preference(-5),
    });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(await readJson(response)).toEqual({
      status: 'pending_payment',
      checkoutId: CHECKOUT,
      method: 'mercadopago',
    });
  });

  it('con un pago aprobado, autorizado o en proceso contesta pago pendiente sin cerrar nada', async () => {
    for (const status of ['approved', 'authorized', 'pending', 'in_process']) {
      const db = fakeRpc({ open_course_checkout: withPreference() });
      const mp = fakeMercadoPago({
        [`GET ${search()}`]: {
          results: [cartPaymentRow(9, status), cartPaymentRow(8, 'rejected')],
        },
      });
      const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
      expect(response.status).toBe(200);
      expect(await readJson(response)).toEqual({
        status: 'pending_payment',
        checkoutId: CHECKOUT,
        method: 'mercadopago',
      });
      expect(mp.calls.map((c) => c.path)).toEqual([search()]);
      expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
    }
  });

  it('una compra con sesión de la otra pasarela contesta pending_overlap sin consultar a nadie', async () => {
    const both: FunctionEnv = { ...ENV, STRIPE_SECRET_KEY: 'sk_test_falsa' };
    let db = fakeRpc({ open_course_checkout: withPreference() });
    let mp = fakeMercadoPago({});
    let response = await handleCreateCartCheckout(
      post(body({ method: 'card' })),
      checkoutDeps(db.rpc, mp.fetch, both),
    );
    expect(response.status).toBe(409);
    expect(await readJson(response)).toEqual({ error: 'pending_overlap' });
    expect(mp.calls).toHaveLength(0);

    db = fakeRpc({
      open_course_checkout: opened({ method: 'card', checkout_session_id: 'cs_test_1' }),
    });
    mp = fakeMercadoPago({});
    response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch, both));
    expect(response.status).toBe(409);
    expect(mp.calls).toHaveLength(0);
  });

  it('si Mercado Pago rechaza o no contesta responde 502, sin la llave en el registro', async () => {
    for (const route of [500, new TypeError('red')]) {
      const db = fakeRpc({ open_course_checkout: opened() });
      const mp = fakeMercadoPago({ 'POST /checkout/preferences': route });
      const deps = checkoutDeps(db.rpc, mp.fetch);
      const response = await handleCreateCartCheckout(post(body()), deps);
      expect(response.status).toBe(502);
      expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
      expect(deps.logLines.join(' ')).not.toContain(TOKEN);
    }
    const db = fakeRpc({ open_course_checkout: withPreference() });
    const mp = fakeMercadoPago({ [`GET ${search()}`]: 500 });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(response.status).toBe(502);
    expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
  });

  it('una dirección de pago que no es de Mercado Pago no se ofrece', async () => {
    const db = fakeRpc({ open_course_checkout: opened(), attach_cart_session: okData(true) });
    const mp = fakeMercadoPago({
      'POST /checkout/preferences': created({
        init_point: 'https://pagos.ejemplo.mx/x',
        sandbox_init_point: undefined,
      }),
    });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(response.status).toBe(502);
    expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
  });
});

// ---------------------------------------------------------------------------------------------
// El aviso de Mercado Pago de un pago del carrito

const hmac = (secret: string, message: string) =>
  createHmac('sha256', secret).update(message).digest('hex');

/** Un aviso firmado del tema payment, como lo manda Mercado Pago */
function paymentNotice(id: string): Request {
  const ts = String(NOW);
  const signature = `ts=${ts},v1=${hmac(SECRET, `id:${id};request-id:r1;ts:${ts};`)}`;
  return new Request(
    `https://f.supabase.co/functions/v1/payment-webhook-mercadopago?data.id=${id}&type=payment`,
    {
      method: 'POST',
      headers: { 'x-signature': signature, 'x-request-id': 'r1' },
      body: JSON.stringify({ action: 'payment.updated', type: 'payment', data: { id } }),
    },
  );
}

const cartPayment = (overrides: Record<string, unknown> = {}) => ({
  id: 777,
  status: 'approved',
  status_detail: 'accredited',
  external_reference: `cart:${CHECKOUT}`,
  metadata: { checkout_id: CHECKOUT, user_id: USER, mode: 'course_cart' },
  transaction_amount: 360,
  currency_id: 'MXN',
  payment_type_id: 'credit_card',
  date_created: '2026-12-10T03:59:00.000-06:00',
  date_approved: '2026-12-10T04:00:00.000-06:00',
  payer: { email: 'alumna@ejemplo.mx', identification: { type: 'RFC', number: 'XAXX010101000' } },
  card: { last_four_digits: '0366', cardholder: { name: 'APRO' } },
  additional_info: { payer: { first_name: 'Alumna' } },
  ...overrides,
});

/** El pago como se guarda, sin los datos del pagador */
const stored = (overrides: Record<string, unknown> = {}) => {
  const { payer: _payer, card: _card, additional_info: _info, ...rest } = cartPayment(overrides);
  return rest;
};

function webhookDeps(
  routes: Record<string, Route | Route[]>,
  replies: Record<string, CourseRpcResult | CourseRpcResult[]> = {},
  options: { courseRpc?: boolean } = {},
) {
  const api = fakeMercadoPago(routes);
  const db = fakeRpc(replies);
  const charges: ChargeNotice[] = [];
  const logLines: string[] = [];
  const deps: MercadoPagoWebhookDeps = {
    env: ENV,
    fetch: api.fetch,
    now: () => NOW,
    log: (line) => logLines.push(line),
    applyCharge: (notice) => {
      charges.push(notice);
      return Promise.resolve('applied');
    },
    applySubscriptionState: () => Promise.resolve('applied'),
    ...(options.courseRpc === false ? {} : { courseRpc: db.rpc }),
  };
  return { deps, api, db, charges, logLines };
}

const pay = (overrides: Record<string, unknown> = {}) => ({
  'GET /v1/payments/777': cartPayment(overrides),
});

describe('aviso de un pago del carrito con Mercado Pago', () => {
  it('aprobado liquida la compra con el monto y la moneda de Mercado Pago, sin pasar por apply_charge', async () => {
    const run = webhookDeps(pay(), {
      settle_course_checkout: okData({ status: 'paid', orders: 2 }),
    });
    const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
    expect(reply.status).toBe(200);
    expect(await reply.text()).toBe('paid');
    expect(run.db.calls).toEqual([
      {
        name: 'settle_course_checkout',
        args: {
          p_checkout: CHECKOUT,
          p_paid_at: '2026-12-10T10:00:00.000Z',
          p_payment_intent: '777',
          p_amount_cents: 36000,
          p_currency: 'mxn',
          p_event_id: '777:approved',
          p_payload: stored(),
        },
      },
    ]);
    // El pago se lee una sola vez
    expect(run.api.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /v1/payments/777']);
    expect(run.charges).toHaveLength(0);
  });

  it('un pago con solo la metadata del carrito también es de la compra, y los centavos se redondean', async () => {
    const run = webhookDeps(pay({ external_reference: undefined, transaction_amount: 359.99 }), {
      settle_course_checkout: okData({ status: 'amount_mismatch' }),
    });
    const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
    expect(reply.status).toBe(200);
    expect(run.db.calls[0]?.args).toMatchObject({ p_checkout: CHECKOUT, p_amount_cents: 35999 });
    expect(run.logLines.join(' ')).toContain('amount_mismatch');
    expect(run.charges).toHaveLength(0);
  });

  it('una ficha de OXXO o una transferencia pendiente alarga el vencimiento de la compra', async () => {
    for (const [status, type] of [
      ['pending', 'ticket'],
      ['in_process', 'bank_transfer'],
    ] as const) {
      const run = webhookDeps(
        pay({
          status,
          payment_type_id: type,
          date_approved: null,
          date_of_expiration: '2026-12-13T04:00:00.000-06:00',
        }),
        { note_mercadopago_cart_pending: okData(true) },
      );
      const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
      expect(reply.status).toBe(200);
      expect(run.db.calls).toEqual([
        {
          name: 'note_mercadopago_cart_pending',
          args: { p_checkout: CHECKOUT, p_expires_at: '2026-12-13T10:00:00.000Z' },
        },
      ]);
    }
  });

  it('una tarjeta en revisión y un pago rechazado no cambian la compra', async () => {
    for (const status of ['in_process', 'pending', 'rejected']) {
      const run = webhookDeps(pay({ status, payment_type_id: 'credit_card' }));
      const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
      expect(reply.status).toBe(200);
      expect(run.db.calls).toHaveLength(0);
      expect(run.charges).toHaveLength(0);
    }
  });

  it('cancelado cierra la compra como vencida si ningún otro pago de la compra sigue vivo', async () => {
    const run = webhookDeps(
      {
        ...pay({ status: 'cancelled', payment_type_id: 'ticket' }),
        // La búsqueda todavía muestra este mismo pago como pendiente, y uno aprobado es de otra compra
        [`GET ${search()}`]: {
          results: [
            cartPaymentRow(777, 'pending'),
            cartPaymentRow(770, 'rejected'),
            cartPaymentRow(771, 'approved', CHECKOUT_2),
          ],
        },
      },
      { close_mercadopago_cart: okData(true) },
    );
    const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
    expect(reply.status).toBe(200);
    expect(await reply.text()).toBe('Cerrada');
    expect(run.api.calls.map((c) => c.path)).toEqual(['/v1/payments/777', search()]);
    expect(run.db.calls).toEqual([
      { name: 'close_mercadopago_cart', args: { p_checkout: CHECKOUT, p_status: 'expired' } },
    ]);
  });

  it('cancelado no cierra la compra si otro pago sigue vivo', async () => {
    for (const other of ['pending', 'in_process', 'approved', 'authorized']) {
      const run = webhookDeps({
        ...pay({ status: 'cancelled' }),
        [`GET ${search()}`]: {
          results: [cartPaymentRow(778, other), cartPaymentRow(777, 'cancelled')],
        },
      });
      const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
      expect(reply.status).toBe(200);
      expect(run.db.calls).toHaveLength(0);
    }
  });

  it('cancelado sin poder buscar los demás pagos responde 502 para que se reintente', async () => {
    const run = webhookDeps({ ...pay({ status: 'cancelled' }), [`GET ${search()}`]: 500 });
    const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
    expect(reply.status).toBe(502);
    expect(run.db.calls).toHaveLength(0);
    expect(run.logLines.join(' ')).not.toContain(TOKEN);
  });

  it('devuelto o con contracargo revierte la compra con el id del pago', async () => {
    for (const [status, reason] of [
      ['refunded', 'refund'],
      ['charged_back', 'chargeback'],
    ] as const) {
      const run = webhookDeps(pay({ status }), {
        reverse_course_checkout: okData({ status: 'refunded', revoked: 2 }),
      });
      const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
      expect(reply.status).toBe(200);
      expect(run.db.calls).toEqual([
        {
          name: 'reverse_course_checkout',
          args: {
            p_checkout: CHECKOUT,
            p_reason: reason,
            p_event_id: `777:${status}`,
            p_payload: stored({ status }),
            p_payment_intent: '777',
          },
        },
      ]);
    }
  });

  it('una compra que no existe contesta 200, y un fallo de la base 500', async () => {
    let run = webhookDeps(pay(), { settle_course_checkout: notFound });
    let reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
    expect(reply.status).toBe(200);
    expect(await reply.text()).toBe('Sin compra');

    run = webhookDeps(
      { ...pay({ status: 'cancelled' }), [`GET ${search()}`]: { results: [] } },
      { close_mercadopago_cart: notFound },
    );
    reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
    expect(reply.status).toBe(200);

    for (const replies of [
      { settle_course_checkout: dbError },
      { settle_course_checkout: { ok: false, status: 404, code: 'PGRST202' } as CourseRpcResult },
    ]) {
      run = webhookDeps(pay(), replies);
      reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
      expect(reply.status).toBe(500);
    }
  });

  it('si Mercado Pago no contesta la lectura del pago responde 502 sin tocar la base', async () => {
    const run = webhookDeps({ 'GET /v1/payments/777': 500 });
    const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
    expect(reply.status).toBe(502);
    expect(run.db.calls).toHaveLength(0);
    expect(run.charges).toHaveLength(0);
  });

  it('un pago del ENARM sigue yendo a apply_charge y no toca las funciones del carrito', async () => {
    const run = webhookDeps(
      pay({
        external_reference: `${USER}|monthly`,
        metadata: { user_id: USER, plan: 'monthly', mode: 'pass' },
        transaction_amount: 149,
      }),
    );
    const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
    expect(await reply.text()).toBe('applied');
    expect(run.charges).toHaveLength(1);
    expect(run.charges[0]).toMatchObject({ userId: USER, plan: 'monthly', kind: 'paid' });
    expect(run.db.calls).toHaveLength(0);
    expect(run.api.calls.map((c) => c.path)).toEqual(['/v1/payments/777']);
  });

  it('sin courseRpc un pago del carrito contesta 503 y no llega a apply_charge', async () => {
    const run = webhookDeps(pay(), {}, { courseRpc: false });
    const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
    expect(reply.status).toBe(503);
    expect(run.charges).toHaveLength(0);
    expect(run.logLines).toHaveLength(1);
  });

  it('un pago del carrito sin una compra legible se ignora con 200', async () => {
    const run = webhookDeps(pay({ external_reference: 'cart:otra-cosa', metadata: {} }));
    const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
    expect(reply.status).toBe(200);
    expect(await reply.text()).toBe('Ignorado');
    expect(run.db.calls).toHaveLength(0);
    expect(run.charges).toHaveLength(0);
  });
});
