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
  cartCheckoutOfOrder,
  cartCheckoutOfPayment,
  cartOrderBody,
  cartReference,
  isCartPayment,
  isLegacyCartPayment,
  orderItemsCents,
  pesos,
} from './courseCartMercadoPago.ts';
import type { CourseCheckoutDeps, CourseRpc, CourseRpcResult } from './courseCheckout.ts';
import { handleMercadoPagoWebhook } from './mercadopago.ts';
import { withRateLimit } from './rateLimit.ts';

// Montos de prueba. No son precios reales
const USER = '11111111-1111-4111-8111-111111111111';
const P1 = '22222222-2222-4222-8222-222222222221';
const P2 = '22222222-2222-4222-8222-222222222222';
// El id del producto sin guiones y recortado a los 30 caracteres que acepta Orders
const CODE_1 = '222222222222422282222222222222';
const CODE_2 = CODE_1;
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

const ORD = 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3';
const ORD_2 = 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D4';
const CHECKOUT_URL = `https://www.mercadopago.com.mx/checkout/v1/redirect?order_id=${ORD}`;
const CHECKOUT_URL_2 = `https://www.mercadopago.com.mx/checkout/v1/redirect?order_id=${ORD_2}`;

const withOrder = (extra: Record<string, unknown> = {}) =>
  opened({ existing: true, checkout_session_id: ORD, ...extra });

/** Lo que contesta Mercado Pago al crear la order de la compra */
const createdOrder = (extra: Record<string, unknown> = {}) => ({
  id: ORD,
  type: 'online',
  status: 'created',
  status_detail: 'created',
  checkout_url: CHECKOUT_URL,
  external_reference: `cart_${CHECKOUT}`,
  total_amount: '360.00',
  total_paid_amount: '0.00',
  currency: 'MXN',
  country_code: 'MEX',
  created_date: new Date(NOW).toISOString(),
  items: [
    { external_code: CODE_1, title: 'Mediastino', quantity: 1, unit_price: '90.50' },
    { external_code: CODE_2, title: 'Corazón', quantity: 1, unit_price: '269.50' },
  ],
  ...extra,
});

/** La order como la devuelve GET /v1/orders/{id}, creada hace tantos minutos */
const orderAged = (minutesAgo: number, extra: Record<string, unknown> = {}) =>
  createdOrder({ created_date: new Date(NOW - minutesAgo * MINUTE).toISOString(), ...extra });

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

describe('ayudas de la order del carrito', () => {
  it('pesos en texto con dos decimales y suma de renglones en centavos', () => {
    expect(pesos(9050)).toBe('90.50');
    expect(pesos(36000)).toBe('360.00');
    expect(orderItemsCents(createdOrder().items)).toBe(36000);
    expect(orderItemsCents([{ quantity: 2, unit_price: 0.1 }])).toBe(20);
    expect(orderItemsCents([{ quantity: 1 }])).toBeNull();
    expect(orderItemsCents([{ quantity: 1, unit_price: 'diez' }])).toBeNull();
    expect(orderItemsCents([])).toBeNull();
  });

  it('reconoce la compra por la referencia, y la metadata solo en los pagos de antes', () => {
    // La de ahora y la de las preferencias de antes
    for (const prefix of ['cart_', 'cart:']) {
      const mine = { external_reference: `${prefix}${CHECKOUT}` };
      const odd = { external_reference: `${prefix}otra-cosa` };
      expect(cartCheckoutOfOrder(mine)).toBe(CHECKOUT);
      expect(cartCheckoutOfPayment(mine)).toBe(CHECKOUT);
      expect(cartCheckoutOfOrder(odd)).toBeNull();
      // Una referencia rara del carrito sigue siendo del carrito, para que nunca llegue a apply_charge
      expect(isCartPayment(odd)).toBe(true);
      expect(isLegacyCartPayment(mine)).toBe(false);
    }
    expect(cartCheckoutOfOrder({ external_reference: `cart-${CHECKOUT}` })).toBeNull();
    expect(
      cartCheckoutOfPayment({ metadata: { mode: 'course_cart', checkout_id: CHECKOUT } }),
    ).toBe(CHECKOUT);
    expect(cartCheckoutOfPayment({ external_reference: `${USER}|monthly` })).toBeNull();
    expect(isCartPayment({ external_reference: `${USER}|monthly` })).toBe(false);
    expect(isLegacyCartPayment({ metadata: { mode: 'course_cart' } })).toBe(true);
  });

  it('la referencia de la compra cumple lo que pide Orders', () => {
    expect(cartReference(CHECKOUT)).toBe(`cart_${CHECKOUT}`);
    expect(cartReference(CHECKOUT)).toMatch(/^[0-9A-Za-z_-]{1,64}$/);
  });

  it('la vigencia de la order son los días de la ficha, entre 1 y 30', () => {
    const cart = { checkoutId: CHECKOUT, amountCents: 100, sessionId: null, lines: [] };
    const base = { appUrl: APP, cart, payerEmail: 'alumno@ejemplo.mx' };
    expect(cartOrderBody({ ...base, oxxoExpiresDays: 3 }).expiration_time).toBe('P3D');
    expect(cartOrderBody({ ...base, oxxoExpiresDays: 0 }).expiration_time).toBe('P1D');
    expect(cartOrderBody({ ...base, oxxoExpiresDays: 90 }).expiration_time).toBe('P30D');
  });
});

describe('create-cart-checkout con Mercado Pago (Orders)', () => {
  it('crea la order con un renglón por curso, la referencia de la compra y su vigencia', async () => {
    const db = fakeRpc({ open_course_checkout: opened(), attach_cart_session: okData(true) });
    const mp = fakeMercadoPago({ 'POST /v1/orders': createdOrder() });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(response.status).toBe(200);
    expect(await readJson(response)).toEqual({
      status: 'open',
      checkoutId: CHECKOUT,
      url: CHECKOUT_URL,
    });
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
    expect(call?.path).toBe('/v1/orders');
    expect(call?.auth).toBe(`Bearer ${TOKEN}`);
    expect(call?.idempotency).toBe(`cart-${CHECKOUT}-${String(NOW)}`);
    expect(call?.body).toEqual({
      type: 'online',
      processing_mode: 'manual',
      total_amount: '360.00',
      external_reference: `cart_${CHECKOUT}`,
      description: 'Studiare',
      expiration_time: 'P3D',
      payer: { email: 'alumno@ejemplo.mx' },
      items: [
        { external_code: CODE_1, title: 'Mediastino', unit_price: '90.50', quantity: 1 },
        { external_code: CODE_2, title: 'Corazón', unit_price: '269.50', quantity: 1 },
      ],
      config: {
        statement_descriptor: 'STUDIARE',
        online: {
          success_url: cartResultUrl(APP, CHECKOUT),
          pending_url: cartResultUrl(APP, CHECKOUT),
          failure_url: cartResultUrl(APP, CHECKOUT, 'cancelado'),
          auto_return: 'approved',
        },
      },
    });
    // El correo solo viaja a Mercado Pago. No llega a la base
    expect(JSON.stringify(db.calls)).not.toContain('alumno@ejemplo.mx');
    expect(db.calls[1]).toEqual({
      name: 'attach_cart_session',
      args: { p_checkout: CHECKOUT, p_session: ORD, p_expires_at: '2026-12-10T11:00:00.000Z' },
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
  });

  it('si Mercado Pago cobraría otro total, en otra moneda, para otra compra o sin dirección, cancela la order', async () => {
    for (const reply of [
      createdOrder({ total_amount: '400.00' }),
      createdOrder({ currency: 'ARS' }),
      createdOrder({ external_reference: `cart_${CHECKOUT_2}` }),
      createdOrder({ checkout_url: undefined }),
      createdOrder({ checkout_url: 'https://pagos.ejemplo.mx/x' }),
    ]) {
      const db = fakeRpc({ open_course_checkout: opened(), attach_cart_session: okData(true) });
      const mp = fakeMercadoPago({
        'POST /v1/orders': reply,
        [`POST /v1/orders/${ORD}/cancel`]: { id: ORD, status: 'canceled' },
      });
      const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
      expect(response.status).toBe(502);
      expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
      expect(mp.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
        'POST /v1/orders',
        `POST /v1/orders/${ORD}/cancel`,
      ]);
      expect(mp.calls[1]?.idempotency).toBe(`cancel-${ORD}-${String(NOW)}`);
    }
  });

  it('cada intento de cancelar una order lleva su propia llave de idempotencia', async () => {
    const mp = fakeMercadoPago({
      [`GET /v1/orders/${ORD}`]: orderAged(90),
      [`POST /v1/orders/${ORD}/cancel`]: 409,
    });
    for (const later of [0, 5000]) {
      const db = fakeRpc({ open_course_checkout: withOrder() });
      const deps = { ...checkoutDeps(db.rpc, mp.fetch), now: () => NOW + later };
      await handleCreateCartCheckout(post(body()), deps);
    }
    const keys = mp.calls.filter((c) => c.method === 'POST').map((c) => c.idempotency);
    expect(keys).toEqual([`cancel-${ORD}-${String(NOW)}`, `cancel-${ORD}-${String(NOW + 5000)}`]);
  });

  it('sin correo válido, sin https o sin título no llama a Mercado Pago y dice por qué sin el correo', async () => {
    const long = `${'a'.repeat(120)}@ejemplo.mx`;
    const untitled = opened({ lines: [{ ...lines[0], title: '   ' }, lines[1]] });
    const http = { ...ENV, APP_URL: 'http://app.ejemplo.mx' };
    for (const [email, env, cart, reason] of [
      [null, ENV, opened(), 'La cuenta no tiene un correo válido'],
      ['', ENV, opened(), 'La cuenta no tiene un correo válido'],
      ['alumno.sin.arroba', ENV, opened(), 'La cuenta no tiene un correo válido'],
      [long, ENV, opened(), 'La cuenta no tiene un correo válido'],
      ['alumno@ejemplo.mx', http, opened(), 'APP_URL no es https'],
      ['alumno@ejemplo.mx', { ...ENV, APP_URL: 'app' }, opened(), 'APP_URL no es https'],
      ['alumno@ejemplo.mx', ENV, untitled, 'Un renglón no tiene título'],
    ] as const) {
      const db = fakeRpc({ open_course_checkout: cart });
      const mp = fakeMercadoPago({ 'POST /v1/orders': createdOrder() });
      const deps = checkoutDeps(db.rpc, mp.fetch, env, { id: USER, email });
      const response = await handleCreateCartCheckout(post(body()), deps);
      expect(response.status).toBe(502);
      expect(await readJson(response)).toEqual({ error: 'provider' });
      expect(mp.calls).toHaveLength(0);
      expect(deps.logLines).toEqual([
        `No se mandó a Mercado Pago la order de la compra ${CHECKOUT}. ${reason}`,
      ]);
    }
  });

  it('un rechazo de Orders deja en el registro sus códigos, sin correos ni llaves', async () => {
    const db = fakeRpc({ open_course_checkout: opened() });
    const rejected = {
      errors: [
        {
          code: 'invalid_email_for_sandbox',
          message: `El correo alumno@ejemplo.mx no sirve ${'x'.repeat(300)}`,
          details: ['payer.email: alumno@ejemplo.mx', 'APP_USR-123-abc'],
        },
        { code: 'property_value' },
      ],
    };
    const fetchImpl = (() =>
      Promise.resolve(new Response(JSON.stringify(rejected), { status: 400 }))) as typeof fetch;
    const deps = checkoutDeps(db.rpc, fetchImpl);
    const response = await handleCreateCartCheckout(post(body()), deps);
    expect(response.status).toBe(502);
    const [line = ''] = deps.logLines;
    expect(line).toContain('estado 400, error invalid_email_for_sandbox | El correo [correo] no');
    expect(line).toContain('payer.email: [correo] [llave]');
    expect(line).toContain('error property_value');
    expect(line).not.toContain('ejemplo.mx');
    expect(line).not.toContain('APP_USR');
    expect(line).not.toContain('x'.repeat(120));
  });

  it('no manda una compra cuyos renglones no suman el total de la base', async () => {
    const db = fakeRpc({ open_course_checkout: opened({ amount_cents: 36001 }) });
    const mp = fakeMercadoPago({ 'POST /v1/orders': createdOrder() });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(response.status).toBe(502);
    expect(mp.calls).toHaveLength(0);
  });

  it('si la base no contesta al ligarla cancela la order y responde 502, aunque cancelar falle', async () => {
    for (const cancelReply of [{ id: ORD }, 500, new TypeError('red')]) {
      const db = fakeRpc({ open_course_checkout: opened(), attach_cart_session: dbError });
      const mp = fakeMercadoPago({
        'POST /v1/orders': createdOrder(),
        [`POST /v1/orders/${ORD}/cancel`]: cancelReply,
      });
      const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
      expect(response.status).toBe(502);
      expect(mp.calls[1]?.path).toBe(`/v1/orders/${ORD}/cancel`);
      expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout', 'attach_cart_session']);
    }
  });

  it('si la compra ya no acepta la order la cancela y vuelve a leer la compra', async () => {
    const db = fakeRpc({
      open_course_checkout: [opened(), opened({ checkout_id: CHECKOUT_2 })],
      attach_cart_session: [okData(false), okData(true)],
    });
    const mp = fakeMercadoPago({
      'POST /v1/orders': [
        createdOrder(),
        createdOrder({
          id: ORD_2,
          checkout_url: CHECKOUT_URL_2,
          external_reference: `cart_${CHECKOUT_2}`,
        }),
      ],
      [`POST /v1/orders/${ORD}/cancel`]: { id: ORD },
    });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(await readJson(response)).toEqual({
      status: 'open',
      checkoutId: CHECKOUT_2,
      url: CHECKOUT_URL_2,
    });
    expect(mp.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /v1/orders',
      `POST /v1/orders/${ORD}/cancel`,
      'POST /v1/orders',
    ]);
  });

  it('una order sin pago de menos de 58 minutos se reusa sin crear otra', async () => {
    const db = fakeRpc({ open_course_checkout: withOrder() });
    const mp = fakeMercadoPago({ [`GET /v1/orders/${ORD}`]: orderAged(30) });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(await readJson(response)).toEqual({
      status: 'open',
      checkoutId: CHECKOUT,
      url: CHECKOUT_URL,
    });
    expect(mp.calls.map((c) => `${c.method} ${c.path}`)).toEqual([`GET /v1/orders/${ORD}`]);
    expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
  });

  it('una order vieja sin pago se cancela, la compra se cierra por su sesión y se abre otra', async () => {
    for (const reply of [orderAged(59), orderAged(5, { checkout_url: undefined })]) {
      const db = fakeRpc({
        open_course_checkout: [withOrder(), opened({ checkout_id: CHECKOUT_2 })],
        close_cart_for_session: okData(true),
        attach_cart_session: okData(true),
      });
      const mp = fakeMercadoPago({
        [`GET /v1/orders/${ORD}`]: reply,
        [`POST /v1/orders/${ORD}/cancel`]: { id: ORD, status: 'canceled' },
        'POST /v1/orders': createdOrder({
          id: ORD_2,
          checkout_url: CHECKOUT_URL_2,
          external_reference: `cart_${CHECKOUT_2}`,
        }),
      });
      const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
      expect(await readJson(response)).toEqual({
        status: 'open',
        checkoutId: CHECKOUT_2,
        url: CHECKOUT_URL_2,
      });
      expect(db.calls.map((c) => c.name)).toEqual([
        'open_course_checkout',
        'close_cart_for_session',
        'open_course_checkout',
        'attach_cart_session',
      ]);
      expect(db.calls[1]?.args).toEqual({
        p_checkout: CHECKOUT,
        p_session: ORD,
        p_status: 'expired',
      });
    }
  });

  it('una order vieja que no se deja cancelar contesta pago pendiente sin cerrar la compra', async () => {
    const db = fakeRpc({ open_course_checkout: withOrder() });
    const mp = fakeMercadoPago({
      [`GET /v1/orders/${ORD}`]: [orderAged(90), orderAged(90, { status: 'created' })],
      [`POST /v1/orders/${ORD}/cancel`]: 409,
    });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(await readJson(response)).toEqual({
      status: 'pending_payment',
      checkoutId: CHECKOUT,
      method: 'mercadopago',
    });
    expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
  });

  it('una order cancelada o vencida cierra la compra y abre otra, también si su aviso la cerró primero', async () => {
    for (const status of ['canceled', 'expired']) {
      for (const closedHere of [true, false]) {
        const db = fakeRpc({
          open_course_checkout: [withOrder(), opened({ checkout_id: CHECKOUT_2 })],
          close_cart_for_session: okData(closedHere),
          attach_cart_session: okData(true),
        });
        const mp = fakeMercadoPago({
          [`GET /v1/orders/${ORD}`]: orderAged(10, { status }),
          'POST /v1/orders': createdOrder({
            id: ORD_2,
            checkout_url: CHECKOUT_URL_2,
            external_reference: `cart_${CHECKOUT_2}`,
          }),
        });
        const response = await handleCreateCartCheckout(
          post(body()),
          checkoutDeps(db.rpc, mp.fetch),
        );
        expect(await readJson(response)).toEqual({
          status: 'open',
          checkoutId: CHECKOUT_2,
          url: CHECKOUT_URL_2,
        });
        expect(mp.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
          `GET /v1/orders/${ORD}`,
          'POST /v1/orders',
        ]);
        expect(db.calls.map((c) => c.name)).toEqual([
          'open_course_checkout',
          'close_cart_for_session',
          'open_course_checkout',
          'attach_cart_session',
        ]);
      }
    }
  });

  it('si la compra se pagó entre la cancelación y el cierre, la base dice que ya es suyo', async () => {
    const db = fakeRpc({
      open_course_checkout: [
        withOrder(),
        okData({ ok: false, reason: 'already_owned', product_id: P1 }),
      ],
      close_cart_for_session: okData(false),
    });
    const mp = fakeMercadoPago({
      [`GET /v1/orders/${ORD}`]: orderAged(90),
      [`POST /v1/orders/${ORD}/cancel`]: { id: ORD, status: 'canceled' },
    });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(response.status).toBe(409);
    expect(await readJson(response)).toMatchObject({ error: 'already_owned' });
    // No se abrió otra order
    expect(mp.calls.some((c) => c.method === 'POST' && c.path === '/v1/orders')).toBe(false);
  });

  it('una order fallida se cancela en Mercado Pago antes de cerrar la compra y abrir otra', async () => {
    // 200 si la dejó cancelar, 400 si contesta que ya no se puede cancelar y sigue fallida
    for (const cancelReply of [{ id: ORD, status: 'canceled' }, 400]) {
      const db = fakeRpc({
        open_course_checkout: [withOrder(), opened({ checkout_id: CHECKOUT_2 })],
        close_cart_for_session: okData(true),
        attach_cart_session: okData(true),
      });
      const mp = fakeMercadoPago({
        [`GET /v1/orders/${ORD}`]: orderAged(10, { status: 'failed' }),
        [`POST /v1/orders/${ORD}/cancel`]: cancelReply,
        'POST /v1/orders': createdOrder({
          id: ORD_2,
          checkout_url: CHECKOUT_URL_2,
          external_reference: `cart_${CHECKOUT_2}`,
        }),
      });
      const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
      expect(await readJson(response)).toEqual({
        status: 'open',
        checkoutId: CHECKOUT_2,
        url: CHECKOUT_URL_2,
      });
      expect(mp.calls.slice(0, 2).map((c) => `${c.method} ${c.path}`)).toEqual([
        `GET /v1/orders/${ORD}`,
        `POST /v1/orders/${ORD}/cancel`,
      ]);
      expect(db.calls[1]).toEqual({
        name: 'close_cart_for_session',
        args: { p_checkout: CHECKOUT, p_session: ORD, p_status: 'expired' },
      });
    }
  });

  it('una order fallida que Mercado Pago no pudo cancelar, o que se pagó al cancelarla, no se cierra', async () => {
    for (const [cancelReply, after] of [
      [500, 'failed'],
      [429, 'failed'],
      [400, 'processed'],
      [new TypeError('red'), 'failed'],
    ] as [Route, string][]) {
      const db = fakeRpc({ open_course_checkout: withOrder() });
      const mp = fakeMercadoPago({
        [`GET /v1/orders/${ORD}`]: [
          orderAged(10, { status: 'failed' }),
          orderAged(10, { status: after }),
        ],
        [`POST /v1/orders/${ORD}/cancel`]: cancelReply,
      });
      const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
      expect(response.status).toBe(502);
      expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
    }
  });

  it('con un pago acreditado, en proceso o una ficha por pagar contesta pago pendiente sin cerrar nada', async () => {
    for (const status of ['processed', 'processing', 'action_required', 'in_review']) {
      const db = fakeRpc({ open_course_checkout: withOrder() });
      const mp = fakeMercadoPago({ [`GET /v1/orders/${ORD}`]: orderAged(120, { status }) });
      const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
      expect(response.status).toBe(200);
      expect(await readJson(response)).toEqual({
        status: 'pending_payment',
        checkoutId: CHECKOUT,
        method: 'mercadopago',
      });
      expect(mp.calls.map((c) => c.method)).toEqual(['GET']);
      expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
    }
  });

  it('solo dice canReplace si la base contesta can_replace, y abre una sola vez', async () => {
    for (const [extra, canReplace] of [
      [{ can_replace: true }, true],
      // La base sin 20270201000001 devuelve la misma compra sin ese dato
      [{}, false],
      [{ can_replace: 'true' }, false],
    ] as const) {
      const db = fakeRpc({ open_course_checkout: withOrder(extra) });
      const mp = fakeMercadoPago({
        [`GET /v1/orders/${ORD}`]: orderAged(120, {
          status: 'action_required',
          status_detail: 'waiting_payment',
        }),
      });
      const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
      expect(await readJson(response)).toEqual({
        status: 'pending_payment',
        checkoutId: CHECKOUT,
        method: 'mercadopago',
        voucher: true,
        ...(canReplace ? { canReplace: true } : {}),
      });
      expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
      expect(mp.calls.map((c) => c.method)).toEqual(['GET']);
    }
  });

  it('contestar que hay una ficha en espera cuenta una sola petición en el tope del alumno', async () => {
    const db = fakeRpc({ open_course_checkout: withOrder({ can_replace: true }) });
    const mp = fakeMercadoPago({
      [`GET /v1/orders/${ORD}`]: orderAged(120, {
        status: 'action_required',
        status_detail: 'waiting_payment',
      }),
    });
    const taken: string[] = [];
    // Igual que en create-cart-checkout/index.ts
    const serve = withRateLimit(
      'create-cart-checkout',
      (request) => handleCreateCartCheckout(request, checkoutDeps(db.rpc, mp.fetch)),
      () => ({
        rpc: (_authorization, name) => {
          taken.push(name);
          return Promise.resolve({ ok: true, data: true });
        },
        log: () => undefined,
        cors: () => ({}),
      }),
    );
    expect(await readJson(await serve(post(body())))).toMatchObject({ canReplace: true });
    expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
    expect(taken).toEqual(['take_rate_limit']);
  });

  it('una ficha por pagar de la misma compra lo dice, y con el sí del alumno se cancela y abre otra', async () => {
    const waiting = orderAged(120, {
      status: 'action_required',
      status_detail: 'waiting_payment',
    });
    let db = fakeRpc({ open_course_checkout: withOrder() });
    let mp = fakeMercadoPago({ [`GET /v1/orders/${ORD}`]: waiting });
    let response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(await readJson(response)).toEqual({
      status: 'pending_payment',
      checkoutId: CHECKOUT,
      method: 'mercadopago',
      voucher: true,
    });
    expect(mp.calls.map((c) => c.method)).toEqual(['GET']);

    db = fakeRpc({
      open_course_checkout: [withOrder(), opened({ checkout_id: CHECKOUT_2 })],
      close_cart_for_session: okData(true),
      attach_cart_session: okData(true),
    });
    mp = fakeMercadoPago({
      [`GET /v1/orders/${ORD}`]: waiting,
      [`POST /v1/orders/${ORD}/cancel`]: { id: ORD, status: 'canceled' },
      'POST /v1/orders': createdOrder({
        id: ORD_2,
        checkout_url: CHECKOUT_URL_2,
        external_reference: `cart_${CHECKOUT_2}`,
      }),
    });
    response = await handleCreateCartCheckout(
      post({ ...body(), discardCheckoutId: CHECKOUT }),
      checkoutDeps(db.rpc, mp.fetch),
    );
    expect(await readJson(response)).toEqual({
      status: 'open',
      checkoutId: CHECKOUT_2,
      url: CHECKOUT_URL_2,
    });
    expect(db.calls[1]?.args).toEqual({
      p_checkout: CHECKOUT,
      p_session: ORD,
      p_status: 'canceled',
    });
  });

  it('una compra con una preferencia de antes del cambio se cierra y se abre otra con Orders', async () => {
    const db = fakeRpc({
      open_course_checkout: [
        opened({ existing: true, checkout_session_id: PREF }),
        opened({ checkout_id: CHECKOUT_2 }),
      ],
      close_cart_for_session: okData(true),
      attach_cart_session: okData(true),
    });
    const mp = fakeMercadoPago({
      'POST /v1/orders': createdOrder({
        id: ORD_2,
        checkout_url: CHECKOUT_URL_2,
        external_reference: `cart_${CHECKOUT_2}`,
      }),
    });
    const response = await handleCreateCartCheckout(post(body()), checkoutDeps(db.rpc, mp.fetch));
    expect(await readJson(response)).toEqual({
      status: 'open',
      checkoutId: CHECKOUT_2,
      url: CHECKOUT_URL_2,
    });
    expect(db.calls[1]).toEqual({
      name: 'close_cart_for_session',
      args: { p_checkout: CHECKOUT, p_session: PREF, p_status: 'expired' },
    });
    expect(mp.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /v1/orders']);
  });

  it('una compra con sesión de la otra pasarela contesta pending_overlap sin consultar a nadie', async () => {
    const both: FunctionEnv = { ...ENV, STRIPE_SECRET_KEY: 'sk_test_falsa' };
    const db = fakeRpc({
      open_course_checkout: opened({ method: 'card', checkout_session_id: 'cs_test_1' }),
    });
    const mp = fakeMercadoPago({});
    const response = await handleCreateCartCheckout(
      post(body()),
      checkoutDeps(db.rpc, mp.fetch, both),
    );
    expect(response.status).toBe(409);
    expect(mp.calls).toHaveLength(0);
  });

  it('si Mercado Pago rechaza o no contesta responde 502, sin la llave en el registro', async () => {
    for (const route of [500, new TypeError('red')]) {
      const db = fakeRpc({ open_course_checkout: opened() });
      const mp = fakeMercadoPago({ 'POST /v1/orders': route });
      const deps = checkoutDeps(db.rpc, mp.fetch);
      const response = await handleCreateCartCheckout(post(body()), deps);
      expect(response.status).toBe(502);
      expect(db.calls.map((c) => c.name)).toEqual(['open_course_checkout']);
      expect(deps.logLines.join(' ')).not.toContain(TOKEN);
    }
    const db = fakeRpc({ open_course_checkout: withOrder() });
    const mp = fakeMercadoPago({ [`GET /v1/orders/${ORD}`]: 500 });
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

// ---------------------------------------------------------------------------------------------
// El aviso de Mercado Pago de una order del carrito (tema order)

/** Un aviso firmado del tema order. Mercado Pago firma el id en minúsculas */
function orderNotice(id: string): Request {
  const ts = String(NOW);
  const signature = `ts=${ts},v1=${hmac(SECRET, `id:${id.toLowerCase()};request-id:r2;ts:${ts};`)}`;
  return new Request(
    `https://f.supabase.co/functions/v1/payment-webhook-mercadopago?data.id=${id}&type=order`,
    {
      method: 'POST',
      headers: { 'x-signature': signature, 'x-request-id': 'r2' },
      body: JSON.stringify({ action: 'order.processed', type: 'order', data: { id } }),
    },
  );
}

const cartOrder = (overrides: Record<string, unknown> = {}) =>
  createdOrder({
    status: 'processed',
    status_detail: 'accredited',
    total_paid_amount: '360.00',
    last_updated_date: '2026-12-10T10:01:00.000Z',
    payer: { email: 'alumna@ejemplo.mx', first_name: 'Alumna' },
    transactions: {
      payments: [
        {
          id: 'PAY01JQ4S4KY8HWQ6NA5PXB65B3D9',
          status: 'processed',
          status_detail: 'accredited',
          amount: '360.00',
          paid_amount: '360.00',
          payment_method: { id: 'visa', type: 'credit_card', token: 'tok-secreto' },
          card: { last_four_digits: '0366' },
        },
      ],
    },
    ...overrides,
  });

const getOrder = (overrides: Record<string, unknown> = {}) => ({
  [`GET /v1/orders/${ORD}`]: cartOrder(overrides),
});

describe('aviso de una order del carrito con Mercado Pago', () => {
  it('una order con la referencia de antes también liquida su compra', async () => {
    const run = webhookDeps(getOrder({ external_reference: `cart:${CHECKOUT}` }), {
      settle_course_checkout: okData({ status: 'paid' }),
    });
    const reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
    expect(await reply.text()).toBe('paid');
    expect(run.db.calls[0]?.args).toMatchObject({ p_checkout: CHECKOUT, p_payment_intent: ORD });
  });

  it('processed liquida la compra con el id de la order, el monto cobrado y sin datos del pagador', async () => {
    const run = webhookDeps(getOrder(), {
      settle_course_checkout: okData({ status: 'paid' }),
    });
    const reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
    expect(reply.status).toBe(200);
    expect(await reply.text()).toBe('paid');
    expect(run.charges).toHaveLength(0);
    expect(run.db.calls).toHaveLength(1);
    const args = run.db.calls[0]?.args ?? {};
    expect(run.db.calls[0]?.name).toBe('settle_course_checkout');
    expect(args).toMatchObject({
      p_checkout: CHECKOUT,
      p_paid_at: '2026-12-10T10:01:00.000Z',
      p_payment_intent: ORD,
      p_amount_cents: 36000,
      p_currency: 'mxn',
      p_event_id: `${ORD}:processed`,
    });
    const payload = JSON.stringify(args.p_payload);
    expect(payload).not.toContain('alumna@ejemplo.mx');
    expect(payload).not.toContain('tok-secreto');
    expect(payload).not.toContain('0366');
  });

  it('a meses con intereses liquida con el precio de la order, no con lo que pagó de más el alumno', async () => {
    const run = webhookDeps(getOrder({ total_paid_amount: '412.20' }), {
      settle_course_checkout: okData({ status: 'paid' }),
    });
    const reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
    expect(await reply.text()).toBe('paid');
    expect(run.db.calls[0]?.args).toMatchObject({ p_amount_cents: 36000 });
  });

  it('un pago por debajo del precio de la order viaja tal cual, para que la base lo detenga', async () => {
    const run = webhookDeps(getOrder({ total_paid_amount: '300.00' }), {
      settle_course_checkout: okData({ status: 'amount_mismatch' }),
    });
    await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
    expect(run.db.calls[0]?.args).toMatchObject({ p_amount_cents: 30000 });
  });

  it('una ficha de OXXO o una transferencia SPEI por pagar alarga el vencimiento de la compra', async () => {
    for (const [detail, type] of [
      ['waiting_payment', 'ticket'],
      ['waiting_transfer', 'bank_transfer'],
    ] as const) {
      const run = webhookDeps(
        getOrder({
          status: 'action_required',
          status_detail: detail,
          transactions: {
            payments: [
              {
                id: 'PAY1',
                status: 'action_required',
                payment_method: { id: 'oxxo', type },
                date_of_expiration: '2026-12-13T10:00:00.000Z',
              },
            ],
          },
        }),
        { note_mercadopago_cart_pending: okData(true) },
      );
      const reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
      expect(await reply.text()).toBe('Pendiente');
      expect(run.db.calls).toEqual([
        {
          name: 'note_mercadopago_cart_pending',
          args: { p_checkout: CHECKOUT, p_expires_at: '2026-12-13T10:00:00.000Z' },
        },
      ]);
    }
  });

  it('sin fecha en la ficha, el vencimiento sale de la duración contada desde que se creó la order', async () => {
    for (const [payment, order] of [
      [{ expiration_time: 'P3D' }, {}],
      [{ expiration_time: 'PT72H' }, {}],
      [{}, { expiration_time: 'P3D' }],
    ] as const) {
      const run = webhookDeps(
        getOrder({
          status: 'action_required',
          status_detail: 'waiting_payment',
          created_date: '2026-12-10T10:00:00.000Z',
          ...order,
          transactions: { payments: [{ id: 'PAY1', status: 'action_required', ...payment }] },
        }),
        { note_mercadopago_cart_pending: okData(true) },
      );
      await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
      expect(run.db.calls[0]?.args).toEqual({
        p_checkout: CHECKOUT,
        p_expires_at: '2026-12-13T10:00:00.000Z',
      });
    }
  });

  it('una tarjeta con 3DS por confirmar, una order creada o fallida no cambian la compra', async () => {
    for (const [status, detail] of [
      ['action_required', 'pending_challenge'],
      ['created', 'created'],
      ['failed', 'rejected_by_issuer'],
      ['processing', 'in_process'],
    ]) {
      const run = webhookDeps(getOrder({ status, status_detail: detail }));
      const reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
      expect(await reply.text()).toBe('Sin cambios');
      expect(run.db.calls).toHaveLength(0);
    }
  });

  it('cancelada o vencida cierra la compra como vencida', async () => {
    for (const status of ['canceled', 'expired']) {
      const run = webhookDeps(getOrder({ status, status_detail: status }), {
        close_cart_for_session: okData(true),
      });
      const reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
      expect(await reply.text()).toBe('Cerrada');
      expect(run.db.calls).toEqual([
        {
          name: 'close_cart_for_session',
          args: { p_checkout: CHECKOUT, p_session: ORD, p_status: 'expired' },
        },
      ]);
    }
  });

  it('devuelta o con contracargo revierte la compra, y un contracargo que ganó el vendedor no', async () => {
    for (const [status, reason] of [
      ['refunded', 'refund'],
      ['charged_back', 'chargeback'],
    ]) {
      const run = webhookDeps(getOrder({ status, status_detail: 'settled' }), {
        reverse_course_checkout: okData({ status: 'reversed' }),
      });
      const reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
      expect(await reply.text()).toBe('reversed');
      expect(run.db.calls[0]?.name).toBe('reverse_course_checkout');
      expect(run.db.calls[0]?.args).toMatchObject({
        p_checkout: CHECKOUT,
        p_reason: reason,
        p_event_id: `${ORD}:${status}`,
        p_payment_intent: ORD,
      });
    }
    const run = webhookDeps(getOrder({ status: 'charged_back', status_detail: 'reimbursed' }));
    const reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
    expect(await reply.text()).toBe('Sin cambios');
    expect(run.db.calls).toHaveLength(0);
  });

  it('una compra que no existe contesta 200, un fallo de la base 500 y uno de Mercado Pago 502', async () => {
    let run = webhookDeps(getOrder(), { settle_course_checkout: notFound });
    let reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
    expect(reply.status).toBe(200);
    expect(await reply.text()).toBe('Sin compra');

    run = webhookDeps(getOrder(), { settle_course_checkout: dbError });
    reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
    expect(reply.status).toBe(500);

    run = webhookDeps({ [`GET /v1/orders/${ORD}`]: 500 });
    reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
    expect(reply.status).toBe(502);
    expect(run.db.calls).toHaveLength(0);
  });

  it('una order que no es del carrito se ignora, y sin courseRpc la del carrito contesta 503', async () => {
    let run = webhookDeps(getOrder({ external_reference: 'otra-cosa' }));
    let reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
    expect(await reply.text()).toBe('Ignorado');
    expect(run.db.calls).toHaveLength(0);

    run = webhookDeps(getOrder(), {}, { courseRpc: false });
    reply = await handleMercadoPagoWebhook(orderNotice(ORD), run.deps);
    expect(reply.status).toBe(503);
  });

  it('un aviso de order con firma mala contesta 401 y no consulta a nadie', async () => {
    const run = webhookDeps(getOrder());
    const request = orderNotice(ORD);
    const forged = new Request(request.url, {
      method: 'POST',
      headers: { 'x-signature': `ts=${String(NOW)},v1=00`, 'x-request-id': 'r2' },
      body: '{}',
    });
    const reply = await handleMercadoPagoWebhook(forged, run.deps);
    expect(reply.status).toBe(401);
    expect(run.api.calls).toHaveLength(0);
  });

  it('el pago de una order que llega por el tema payment se ignora para no liquidar dos veces', async () => {
    const run = webhookDeps({
      'GET /v1/payments/777': cartPayment({ external_reference: `cart_${CHECKOUT}`, metadata: {} }),
    });
    const reply = await handleMercadoPagoWebhook(paymentNotice('777'), run.deps);
    expect(await reply.text()).toBe('Ignorado');
    expect(run.db.calls).toHaveLength(0);
    expect(run.charges).toHaveLength(0);
  });
});
