import { describe, expect, it } from 'vitest';
import { handleCartEvent } from './courseCart.ts';
import type { CourseRpcResult } from './courseCheckout.ts';
import {
  handleCoursePaymentRecheck,
  type CoursePaymentRecheckDeps,
} from './coursePaymentRecheck.ts';
import type { RpcResult } from './video.ts';

// Montos de prueba. No son precios reales
const APP = 'https://app.ejemplo.mx';
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CHECKOUT = '44444444-4444-4444-8444-444444444444';
const OTHER = '44444444-4444-4444-8444-444444444445';
const SESSION = 'cs_test_cart1';
const ORD = 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3';
const NOW = Date.parse('2026-12-18T16:00:00.000Z');
const EXPIRES = '2026-12-18T16:30:00.000Z';
const STRIPE = 'https://api.stripe.com';
const MP = 'https://api.mercadopago.com';

type Route = Record<string, unknown> | number | Error;

interface NetCall {
  method: string;
  url: string;
  auth: string | null;
}

/** Stripe y Mercado Pago de mentira. Cada ruta contesta un objeto, un estado de error o un fallo de red */
function fakeNet(routes: Record<string, Route> = {}) {
  const calls: NetCall[] = [];
  const impl = ((input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? 'GET';
    calls.push({ method, url, auth: new Headers(init?.headers).get('authorization') });
    const route = routes[`${method} ${url}`];
    if (route === undefined) return Promise.resolve(new Response('{}', { status: 404 }));
    if (route instanceof Error) return Promise.reject(route);
    if (typeof route === 'number') return Promise.resolve(new Response('{}', { status: route }));
    return Promise.resolve(new Response(JSON.stringify(route)));
  }) as typeof fetch;
  return { fetch: impl, calls };
}

interface DbCall {
  /** admin si fue con el token del administrador, service si fue con la llave de servicio */
  as: 'admin' | 'service';
  authorization?: string;
  name: string;
  args: Record<string, unknown>;
}

const okData = (data: unknown): CourseRpcResult => ({ ok: true, data });
const dbError: CourseRpcResult = { ok: false, status: 500, code: 'XX000' };

const target = (extra: Record<string, unknown> = {}) =>
  okData({
    checkout_id: CHECKOUT,
    status: 'pending',
    provider: 'stripe',
    method: 'card',
    session_id: SESSION,
    expires_at: EXPIRES,
    ...extra,
  });

const mpTarget = (extra: Record<string, unknown> = {}) =>
  target({ provider: 'mercadopago', method: 'mercadopago', session_id: ORD, ...extra });

interface Options {
  begin?: RpcResult;
  /** Lo que contesta cada función de servicio. Con una lista, una por llamada */
  service?: Record<string, CourseRpcResult | CourseRpcResult[]>;
  net?: Record<string, Route>;
  env?: CoursePaymentRecheckDeps['env'];
}

function harness(options: Options = {}) {
  const db: DbCall[] = [];
  const logs: string[] = [];
  const net = fakeNet(options.net);
  const replies: Record<string, CourseRpcResult | CourseRpcResult[]> = {
    course_payment_recheck_target: target(),
    ...options.service,
  };
  const queue = new Map<string, CourseRpcResult[]>(
    Object.entries(replies).map(([name, value]) => [
      name,
      Array.isArray(value) ? [...value] : [value],
    ]),
  );
  const deps: CoursePaymentRecheckDeps = {
    env: options.env ?? {
      APP_URL: APP,
      STRIPE_SECRET_KEY: 'sk_test_falsa',
      MERCADOPAGO_ACCESS_TOKEN: 'token-de-prueba-mp',
    },
    fetch: net.fetch,
    now: () => NOW,
    log: (line) => logs.push(line),
    authenticate: (authorization) =>
      Promise.resolve(
        authorization === 'Bearer admin' || authorization === 'Bearer alumno'
          ? { id: ADMIN, email: null }
          : null,
      ),
    rpc: (authorization, name, args) => {
      db.push({ as: 'admin', authorization, name, args });
      return Promise.resolve(options.begin ?? { ok: true, data: true });
    },
    serviceRpc: (name, args) => {
      db.push({ as: 'service', name, args });
      const list = queue.get(name);
      if (!list) return Promise.resolve({ ok: true, data: null });
      const next = list.length > 1 ? list.shift() : list[0];
      return Promise.resolve(next ?? { ok: true, data: null });
    },
  };
  const service = (name: string) =>
    db.filter((call) => call.as === 'service' && call.name === name);
  return { deps, db, logs, net, service };
}

function post(
  body: unknown = { checkoutId: CHECKOUT },
  authorization: string | null = 'Bearer admin',
) {
  return new Request('https://f.supabase.co/functions/v1/course-payment-recheck', {
    method: 'POST',
    headers: { origin: APP, ...(authorization ? { authorization } : {}) },
    body: JSON.stringify(body),
  });
}

async function run(options: Options = {}, request: Request = post()) {
  const h = harness(options);
  const response = await handleCoursePaymentRecheck(request, h.deps);
  const raw = await response.text();
  const body = (raw === '' ? {} : JSON.parse(raw)) as Record<string, unknown>;
  return { ...h, response, raw, body };
}

/** La sesión de Checkout como la devuelve Stripe, con datos del pagador que nunca deben salir de aquí */
const session = (extra: Record<string, unknown> = {}) => ({
  id: SESSION,
  object: 'checkout.session',
  status: 'complete',
  payment_status: 'paid',
  payment_intent: 'pi_1',
  amount_total: 36000,
  currency: 'mxn',
  created: 1797000000,
  customer_details: {
    email: 'alumna@ejemplo.mx',
    name: 'Alumna Ejemplo',
    address: { postal_code: '97000' },
  },
  metadata: { mode: 'course_cart', checkout_id: CHECKOUT, method: 'card' },
  ...extra,
});

const stripeRoute = (extra: Record<string, unknown> = {}): Record<string, Route> => ({
  [`GET ${STRIPE}/v1/checkout/sessions/${SESSION}`]: session(extra),
});

/** La order como la devuelve GET /v1/orders/{id}, con datos del pagador y de la tarjeta */
const order = (extra: Record<string, unknown> = {}) => ({
  id: ORD,
  type: 'online',
  status: 'processed',
  status_detail: 'accredited',
  external_reference: `cart_${CHECKOUT}`,
  total_amount: '360.00',
  total_paid_amount: '360.00',
  currency: 'MXN',
  created_date: '2026-12-18T15:00:00.000Z',
  last_updated_date: '2026-12-18T15:01:00.000Z',
  payer: { email: 'alumna@ejemplo.mx', first_name: 'Alumna' },
  transactions: {
    payments: [
      {
        id: 'PAY01JQ4S4KY8HWQ6NA5PXB65B3D9',
        status: 'processed',
        amount: '360.00',
        payment_method: { id: 'visa', type: 'credit_card', token: 'tok-secreto' },
        card: { last_four_digits: '0366' },
      },
    ],
  },
  ...extra,
});

const mpRoute = (extra: Record<string, unknown> = {}): Record<string, Route> => ({
  [`GET ${MP}/v1/orders/${ORD}`]: order(extra),
});

const PAYER = ['alumna@ejemplo.mx', 'Alumna', '97000', 'tok-secreto', '0366'];
const withoutPayer = (text: string) => PAYER.every((piece) => !text.includes(piece));

describe('quién puede consultar', () => {
  it('sin sesión contesta 401 y no toca la base ni la pasarela', async () => {
    const r = await run({}, post({ checkoutId: CHECKOUT }, null));
    expect(r.response.status).toBe(401);
    expect(r.body).toEqual({ error: 'unauthorized' });
    expect(r.db).toHaveLength(0);
    expect(r.net.calls).toHaveLength(0);
  });

  it('quien no es administrador recibe 403 antes de leer la compra o de hablar con la pasarela', async () => {
    const r = await run(
      { begin: { ok: false, status: 403, code: '42501' }, net: stripeRoute() },
      post({ checkoutId: CHECKOUT }, 'Bearer alumno'),
    );
    expect(r.response.status).toBe(403);
    expect(r.body).toEqual({ error: 'forbidden' });
    // Lo único que se llamó fue la revisión de la base, con el token de quien pidió y no con la llave de servicio
    expect(r.db).toEqual([
      {
        as: 'admin',
        authorization: 'Bearer alumno',
        name: 'admin_begin_payment_recheck',
        args: { p_checkout: CHECKOUT },
      },
    ]);
    expect(r.net.calls).toHaveLength(0);
  });

  it('una sesión que la base ya no reconoce contesta 401', async () => {
    for (const begin of [
      { ok: false, status: 400, code: '28000' },
      { ok: false, status: 401, code: 'PGRST301' },
    ] as RpcResult[]) {
      const r = await run({ begin });
      expect(r.response.status).toBe(401);
      expect(r.service('course_payment_recheck_target')).toHaveLength(0);
    }
  });

  it('si la revisión de la base falla contesta 500 y no sigue', async () => {
    const r = await run({ begin: { ok: false, status: 500, code: 'XX000' }, net: stripeRoute() });
    expect(r.response.status).toBe(500);
    expect(r.body).toEqual({ error: 'database' });
    expect(r.db).toHaveLength(1);
    expect(r.net.calls).toHaveLength(0);
  });

  it('publicada antes que su migración contesta not_configured, no un error de la base', async () => {
    const r = await run({
      begin: { ok: false, status: 404, code: 'PGRST202' },
      net: stripeRoute(),
    });
    expect(r.response.status).toBe(503);
    expect(r.body).toEqual({ error: 'not_configured' });
    expect(r.net.calls).toHaveLength(0);
  });

  it('un id que no es de una compra contesta 400 sin dejar renglón en la bitácora', async () => {
    for (const body of [{}, { checkoutId: 'no-es-un-id' }, { checkoutId: 7 }]) {
      const r = await run({}, post(body));
      expect(r.response.status).toBe(400);
      expect(r.db).toHaveLength(0);
    }
  });

  it('solo acepta POST, y contesta el permiso del navegador', async () => {
    const h = harness();
    const url = 'https://f.supabase.co/functions/v1/course-payment-recheck';
    const options = await handleCoursePaymentRecheck(
      new Request(url, { method: 'OPTIONS', headers: { origin: APP } }),
      h.deps,
    );
    expect(options.status).toBe(204);
    expect(options.headers.get('access-control-allow-origin')).toBe(APP);
    const get = await handleCoursePaymentRecheck(new Request(url), h.deps);
    expect(get.status).toBe(405);
    expect(h.db).toHaveLength(0);
  });
});

describe('la compra en la base', () => {
  it('una compra que no existe contesta not_found sin hablar con la pasarela', async () => {
    const r = await run({ begin: { ok: true, data: false }, net: stripeRoute() });
    expect(r.response.status).toBe(200);
    expect(r.body).toEqual({ status: 'not_found' });
    expect(r.db).toHaveLength(1);
    expect(r.net.calls).toHaveLength(0);
  });

  it('si se borró entre la revisión y la lectura también contesta not_found', async () => {
    const r = await run({ service: { course_payment_recheck_target: okData(null) } });
    expect(r.body).toEqual({ status: 'not_found' });
    expect(r.net.calls).toHaveLength(0);
  });

  it('una compra ya pagada contesta already_paid sin preguntar a la pasarela ni volver a liquidar', async () => {
    const r = await run({
      service: { course_payment_recheck_target: target({ status: 'paid' }) },
      net: stripeRoute(),
    });
    expect(r.response.status).toBe(200);
    expect(r.body).toEqual({ status: 'already_paid' });
    expect(r.net.calls).toHaveLength(0);
    expect(r.service('settle_course_checkout')).toHaveLength(0);
    // Una sola lectura con la llave de servicio, y la revisión con el token del admin antes
    expect(r.db.map((call) => `${call.as} ${call.name}`)).toEqual([
      'admin admin_begin_payment_recheck',
      'service course_payment_recheck_target',
    ]);
  });

  it('una compra devuelta o en disputa, o una cerrada que nunca abrió su pago, contesta closed sin preguntar', async () => {
    for (const extra of [
      { status: 'refunded' },
      { status: 'disputed' },
      { status: 'expired', session_id: null },
    ]) {
      const r = await run({
        service: { course_payment_recheck_target: target(extra) },
        net: stripeRoute(),
      });
      expect(r.body).toEqual({ status: 'closed' });
      expect(r.net.calls).toHaveLength(0);
    }
  });

  it('una compra que nunca abrió su página de pago contesta no_reference', async () => {
    const r = await run({
      service: { course_payment_recheck_target: target({ session_id: null }) },
    });
    expect(r.body).toEqual({ status: 'no_reference' });
    expect(r.net.calls).toHaveLength(0);
  });

  it('si la lectura de la compra falla contesta 500', async () => {
    const r = await run({
      service: { course_payment_recheck_target: dbError },
      net: stripeRoute(),
    });
    expect(r.response.status).toBe(500);
    expect(r.body).toEqual({ error: 'database' });
    expect(r.net.calls).toHaveLength(0);
  });
});

describe('una compra ya cerrada', () => {
  const CLOSED = ['expired', 'failed', 'canceled'];

  it('si la pasarela tiene el pago lo manda a la base, que deja el incidente, y contesta needs_review', async () => {
    for (const status of CLOSED) {
      const stripe = await run({
        service: {
          course_payment_recheck_target: target({ status }),
          settle_course_checkout: okData({ status: 'closed' }),
        },
        net: stripeRoute(),
      });
      expect(stripe.body, status).toEqual({ status: 'needs_review' });
      expect(stripe.service('settle_course_checkout').map((call) => call.args)).toMatchObject([
        { p_checkout: CHECKOUT, p_payment_intent: 'pi_1', p_amount_cents: 36000 },
      ]);

      const mp = await run({
        service: {
          course_payment_recheck_target: mpTarget({ status }),
          settle_course_checkout: okData({ status: 'closed' }),
        },
        net: mpRoute(),
      });
      expect(mp.body, status).toEqual({ status: 'needs_review' });
      expect(mp.service('settle_course_checkout').map((call) => call.args)).toMatchObject([
        { p_checkout: CHECKOUT, p_payment_intent: ORD, p_amount_cents: 36000 },
      ]);
    }
  });

  it('si la pasarela no tiene el pago sigue closed, nunca pendiente, y no liquida nada', async () => {
    for (const status of CLOSED) {
      for (const sessionStatus of ['open', 'complete', 'expired']) {
        const r = await run({
          service: {
            course_payment_recheck_target: target({ status }),
            close_cart_for_session: okData(false),
          },
          net: stripeRoute({ status: sessionStatus, payment_status: 'unpaid' }),
        });
        expect(r.body, `${status} ${sessionStatus}`).toEqual({ status: 'closed' });
        expect(r.net.calls).toHaveLength(1);
        expect(r.service('settle_course_checkout')).toHaveLength(0);
      }
      for (const orderStatus of ['created', 'failed', 'canceled']) {
        const r = await run({
          service: {
            course_payment_recheck_target: mpTarget({ status }),
            close_cart_for_session: okData(false),
          },
          net: mpRoute({
            status: orderStatus,
            status_detail: orderStatus,
            total_paid_amount: '0.00',
          }),
        });
        expect(r.body, `${status} ${orderStatus}`).toEqual({ status: 'closed' });
        expect(r.net.calls).toHaveLength(1);
        expect(r.service('settle_course_checkout')).toHaveLength(0);
      }
    }
  });

  it('si la pasarela no contesta lo dice, en vez de dar por hecho que no hay pago', async () => {
    const r = await run({
      service: { course_payment_recheck_target: target({ status: 'expired' }) },
      net: { [`GET ${STRIPE}/v1/checkout/sessions/${SESSION}`]: 500 },
    });
    expect(r.response.status).toBe(502);
    expect(r.body).toEqual({ error: 'provider' });
  });
});

describe('una compra de Stripe', () => {
  it('completa y pagada se liquida con el monto y la moneda de Stripe y un id de aviso propio', async () => {
    const r = await run({
      service: { settle_course_checkout: okData({ status: 'paid', orders: 2 }) },
      net: stripeRoute(),
    });
    expect(r.response.status).toBe(200);
    expect(r.body).toEqual({ status: 'paid' });
    expect(r.net.calls).toEqual([
      {
        method: 'GET',
        url: `${STRIPE}/v1/checkout/sessions/${SESSION}`,
        auth: 'Bearer sk_test_falsa',
      },
    ]);
    const settle = r.service('settle_course_checkout');
    expect(settle).toHaveLength(1);
    expect(settle[0]?.args).toEqual({
      p_checkout: CHECKOUT,
      p_paid_at: new Date(NOW).toISOString(),
      p_payment_intent: 'pi_1',
      p_amount_cents: 36000,
      p_currency: 'mxn',
      p_event_id: `recheck:${CHECKOUT}:paid`,
      p_payload: {
        source: 'admin_recheck',
        object: 'checkout.session',
        id: SESSION,
        status: 'complete',
        payment_status: 'paid',
        payment_intent: 'pi_1',
        amount_total: 36000,
        currency: 'mxn',
      },
    });
    // El orden. Primero el permiso y la bitácora, luego la lectura, y al final la liquidación
    expect(r.db.map((call) => `${call.as} ${call.name}`)).toEqual([
      'admin admin_begin_payment_recheck',
      'service course_payment_recheck_target',
      'service settle_course_checkout',
    ]);
  });

  it('liquida con los mismos datos que arma el aviso de Stripe para esa sesión', async () => {
    const r = await run({
      service: { settle_course_checkout: okData({ status: 'paid' }) },
      net: stripeRoute(),
    });
    const webhook: Record<string, unknown>[] = [];
    await handleCartEvent(
      {
        id: 'evt_1',
        type: 'checkout.session.completed',
        created: 1797000000,
        data: { object: session() },
      },
      {
        env: {},
        fetch: fakeNet().fetch,
        now: () => NOW,
        log: () => undefined,
        rpc: (name, args) => {
          if (name === 'settle_course_checkout') webhook.push(args);
          return Promise.resolve(okData({ status: 'paid' }));
        },
      },
    );
    const mine = r.service('settle_course_checkout')[0]?.args ?? {};
    const theirs = webhook[0] ?? {};
    expect(Object.keys(mine).sort()).toEqual(Object.keys(theirs).sort());
    for (const key of ['p_checkout', 'p_payment_intent', 'p_amount_cents', 'p_currency']) {
      expect(mine[key], key).toEqual(theirs[key]);
    }
    // Lo único distinto es el id del aviso, la hora y lo que se guarda de él
    expect(theirs.p_event_id).toBe('evt_1');
    expect(mine.p_event_id).not.toBe(theirs.p_event_id);
  });

  it('ni la respuesta ni lo que se guarda ni el registro llevan datos del pagador', async () => {
    const r = await run({
      service: { settle_course_checkout: okData({ status: 'paid' }) },
      net: stripeRoute(),
    });
    expect(withoutPayer(r.raw)).toBe(true);
    expect(withoutPayer(JSON.stringify(r.service('settle_course_checkout')[0]?.args))).toBe(true);
    expect(withoutPayer(r.logs.join('\n'))).toBe(true);
    expect(r.logs.join('\n')).not.toContain('sk_test_falsa');
  });

  it('todavía abierta contesta still_pending con su vencimiento y no liquida', async () => {
    const r = await run({ net: stripeRoute({ status: 'open', payment_status: 'unpaid' }) });
    expect(r.response.status).toBe(200);
    expect(r.body).toEqual({ status: 'still_pending', expiresAt: EXPIRES });
    expect(r.service('settle_course_checkout')).toHaveLength(0);
    expect(r.service('close_cart_for_session')).toHaveLength(0);
  });

  it('completa con la ficha de OXXO sin pagar sigue pendiente', async () => {
    const r = await run({ net: stripeRoute({ status: 'complete', payment_status: 'unpaid' }) });
    expect(r.body).toEqual({ status: 'still_pending', expiresAt: EXPIRES });
    expect(r.service('settle_course_checkout')).toHaveLength(0);
  });

  it('vencida cierra la compra por su sesión, como el aviso, y contesta closed', async () => {
    const r = await run({
      service: {
        course_payment_recheck_target: [target(), target({ status: 'expired' })],
        close_cart_for_session: okData(true),
      },
      net: stripeRoute({ status: 'expired', payment_status: 'unpaid' }),
    });
    expect(r.body).toEqual({ status: 'closed' });
    expect(r.service('close_cart_for_session').map((call) => call.args)).toEqual([
      { p_checkout: CHECKOUT, p_session: SESSION, p_status: 'expired' },
    ]);
    expect(r.service('settle_course_checkout')).toHaveLength(0);
  });

  it('si la compra se pagó mientras se consultaba contesta already_paid, sin duplicar', async () => {
    const r = await run({
      service: { settle_course_checkout: okData({ status: 'already_paid' }) },
      net: stripeRoute(),
    });
    expect(r.body).toEqual({ status: 'already_paid' });
    expect(r.service('settle_course_checkout')).toHaveLength(1);
  });

  it('la misma consulta repetida dice lo que tiene la base, pagada o en revisión', async () => {
    const paid = await run({
      service: {
        course_payment_recheck_target: [target(), target({ status: 'paid' })],
        settle_course_checkout: okData({ status: 'duplicate' }),
      },
      net: stripeRoute(),
    });
    expect(paid.body).toEqual({ status: 'already_paid' });
    // La vez anterior terminó en incidente. Repetir no la da por pagada
    const stuck = await run({
      service: { settle_course_checkout: okData({ status: 'duplicate' }) },
      net: stripeRoute(),
    });
    expect(stuck.body).toEqual({ status: 'needs_review' });
  });

  it('un monto que no cuadra lo detiene la base y se dice tal cual', async () => {
    const r = await run({
      service: { settle_course_checkout: okData({ status: 'amount_mismatch' }) },
      net: stripeRoute({ amount_total: 100 }),
    });
    expect(r.body).toEqual({ status: 'amount_mismatch' });
    expect(r.service('settle_course_checkout')[0]?.args).toMatchObject({ p_amount_cents: 100 });
  });

  it('un pago que la base deja como incidente contesta needs_review', async () => {
    for (const status of ['closed', 'intent_conflict']) {
      const r = await run({
        service: { settle_course_checkout: okData({ status }) },
        net: stripeRoute(),
      });
      expect(r.body).toEqual({ status: 'needs_review' });
    }
  });

  it('una sesión que no es de esa compra no liquida nada', async () => {
    for (const metadata of [
      { mode: 'course_cart', checkout_id: OTHER },
      { mode: 'course', order_id: CHECKOUT },
      {},
    ]) {
      const r = await run({ net: stripeRoute({ metadata }) });
      expect(r.response.status).toBe(502);
      expect(r.body).toEqual({ error: 'provider' });
      expect(r.service('settle_course_checkout')).toHaveLength(0);
    }
  });

  it('si Stripe está caído o no hay red contesta 502 y no cambia la compra', async () => {
    const path = `GET ${STRIPE}/v1/checkout/sessions/${SESSION}`;
    for (const route of [500, 404, new Error('sin red')] as Route[]) {
      const r = await run({ net: { [path]: route } });
      expect(r.response.status).toBe(502);
      expect(r.body).toEqual({ error: 'provider' });
      expect(r.db.map((call) => call.name)).toEqual([
        'admin_begin_payment_recheck',
        'course_payment_recheck_target',
      ]);
    }
  });

  it('si la base falla al liquidar contesta 500, para que se vuelva a intentar', async () => {
    const r = await run({ service: { settle_course_checkout: dbError }, net: stripeRoute() });
    expect(r.response.status).toBe(500);
    expect(r.body).toEqual({ error: 'database' });
  });

  it('sin la llave de Stripe contesta not_configured y no llama a nadie', async () => {
    const r = await run({
      env: { APP_URL: APP, MERCADOPAGO_ACCESS_TOKEN: 'token-de-prueba-mp' },
      net: stripeRoute(),
    });
    expect(r.response.status).toBe(503);
    expect(r.body).toEqual({ error: 'not_configured' });
    expect(r.net.calls).toHaveLength(0);
    expect(r.service('settle_course_checkout')).toHaveLength(0);
  });
});

describe('una compra de Mercado Pago', () => {
  it('processed se liquida con el id de la order, su monto y un id de aviso propio, sin datos del pagador', async () => {
    const r = await run({
      service: {
        course_payment_recheck_target: mpTarget(),
        settle_course_checkout: okData({ status: 'paid', orders: 2 }),
      },
      net: mpRoute(),
    });
    expect(r.response.status).toBe(200);
    expect(r.body).toEqual({ status: 'paid' });
    expect(r.net.calls).toEqual([
      { method: 'GET', url: `${MP}/v1/orders/${ORD}`, auth: 'Bearer token-de-prueba-mp' },
    ]);
    const settle = r.service('settle_course_checkout');
    expect(settle).toHaveLength(1);
    expect(settle[0]?.args).toMatchObject({
      p_checkout: CHECKOUT,
      p_paid_at: '2026-12-18T15:01:00.000Z',
      p_payment_intent: ORD,
      p_amount_cents: 36000,
      p_currency: 'mxn',
      p_event_id: `recheck:${ORD}:processed`,
    });
    expect(withoutPayer(JSON.stringify(settle[0]?.args))).toBe(true);
    expect(withoutPayer(r.raw)).toBe(true);
    expect(withoutPayer(r.logs.join('\n'))).toBe(true);
    expect(r.logs.join('\n')).not.toContain('token-de-prueba-mp');
  });

  it('a meses con intereses se liquida con el precio de la order, no con lo que pagó de más el alumno', async () => {
    const r = await run({
      service: {
        course_payment_recheck_target: mpTarget(),
        settle_course_checkout: okData({ status: 'paid' }),
      },
      net: mpRoute({ total_paid_amount: '412.20' }),
    });
    expect(r.body).toEqual({ status: 'paid' });
    expect(r.service('settle_course_checkout')[0]?.args).toMatchObject({ p_amount_cents: 36000 });
  });

  it('un pago por debajo del precio viaja tal cual y la base lo detiene', async () => {
    const r = await run({
      service: {
        course_payment_recheck_target: mpTarget(),
        settle_course_checkout: okData({ status: 'amount_mismatch' }),
      },
      net: mpRoute({ total_paid_amount: '300.00' }),
    });
    expect(r.body).toEqual({ status: 'amount_mismatch' });
    expect(r.service('settle_course_checkout')[0]?.args).toMatchObject({ p_amount_cents: 30000 });
  });

  it('una order sin pagar todavía contesta still_pending y no liquida', async () => {
    for (const status of ['created', 'processing', 'in_review', 'failed']) {
      const r = await run({
        service: { course_payment_recheck_target: mpTarget() },
        net: mpRoute({ status, status_detail: status, total_paid_amount: '0.00' }),
      });
      expect(r.body, status).toEqual({ status: 'still_pending', expiresAt: EXPIRES });
      expect(r.service('settle_course_checkout')).toHaveLength(0);
      expect(r.service('close_cart_for_session')).toHaveLength(0);
    }
  });

  it('una ficha por pagar sigue pendiente, con el vencimiento que la ficha alargó', async () => {
    const later = '2026-12-21T16:00:00.000Z';
    const r = await run({
      service: {
        course_payment_recheck_target: [mpTarget(), mpTarget({ expires_at: later })],
        note_mercadopago_cart_pending: okData(true),
      },
      net: mpRoute({
        status: 'action_required',
        status_detail: 'waiting_payment',
        total_paid_amount: '0.00',
        transactions: {
          payments: [
            {
              id: 'PAY1',
              status: 'action_required',
              payment_method: { id: 'oxxo', type: 'ticket' },
              date_of_expiration: later,
            },
          ],
        },
      }),
    });
    expect(r.body).toEqual({ status: 'still_pending', expiresAt: later });
    expect(r.service('note_mercadopago_cart_pending').map((call) => call.args)).toEqual([
      { p_checkout: CHECKOUT, p_expires_at: later },
    ]);
    expect(r.service('settle_course_checkout')).toHaveLength(0);
  });

  it('cancelada o vencida cierra la compra, como el aviso, y contesta closed', async () => {
    for (const status of ['canceled', 'expired']) {
      const r = await run({
        service: {
          course_payment_recheck_target: [mpTarget(), mpTarget({ status: 'expired' })],
          close_cart_for_session: okData(true),
        },
        net: mpRoute({ status, status_detail: status, total_paid_amount: '0.00' }),
      });
      expect(r.body, status).toEqual({ status: 'closed' });
      expect(r.service('close_cart_for_session').map((call) => call.args)).toEqual([
        { p_checkout: CHECKOUT, p_session: ORD, p_status: 'expired' },
      ]);
    }
  });

  it('si la compra ya estaba pagada por su aviso contesta already_paid, sin duplicar', async () => {
    const r = await run({
      service: {
        course_payment_recheck_target: mpTarget(),
        settle_course_checkout: okData({ status: 'already_paid' }),
      },
      net: mpRoute(),
    });
    expect(r.body).toEqual({ status: 'already_paid' });
    expect(r.service('settle_course_checkout')).toHaveLength(1);
  });

  it('una order de otra compra no liquida nada', async () => {
    const r = await run({
      service: { course_payment_recheck_target: mpTarget() },
      net: mpRoute({ external_reference: `cart_${OTHER}` }),
    });
    expect(r.response.status).toBe(502);
    expect(r.body).toEqual({ error: 'provider' });
    expect(r.service('settle_course_checkout')).toHaveLength(0);
  });

  it('una compra de la cuenta anterior, con preferencia y sin order, contesta no_reference', async () => {
    const r = await run({
      service: {
        course_payment_recheck_target: mpTarget({
          session_id: '123456789-0a1b2c3d-4e5f-6789-abcd-ef0123456789',
        }),
      },
    });
    expect(r.body).toEqual({ status: 'no_reference' });
    expect(r.net.calls).toHaveLength(0);
  });

  it('si Mercado Pago está caído o no hay red contesta 502 y no cambia la compra', async () => {
    for (const route of [500, 404, new Error('sin red')] as Route[]) {
      const r = await run({
        service: { course_payment_recheck_target: mpTarget() },
        net: { [`GET ${MP}/v1/orders/${ORD}`]: route },
      });
      expect(r.response.status).toBe(502);
      expect(r.body).toEqual({ error: 'provider' });
      expect(r.db.map((call) => call.name)).toEqual([
        'admin_begin_payment_recheck',
        'course_payment_recheck_target',
      ]);
    }
  });

  it('si la base falla al liquidar contesta 500', async () => {
    const r = await run({
      service: { course_payment_recheck_target: mpTarget(), settle_course_checkout: dbError },
      net: mpRoute(),
    });
    expect(r.response.status).toBe(500);
    expect(r.body).toEqual({ error: 'database' });
  });

  it('sin el token de Mercado Pago contesta not_configured y no llama a nadie', async () => {
    const r = await run({
      env: { APP_URL: APP, STRIPE_SECRET_KEY: 'sk_test_falsa' },
      service: { course_payment_recheck_target: mpTarget() },
      net: mpRoute(),
    });
    expect(r.response.status).toBe(503);
    expect(r.body).toEqual({ error: 'not_configured' });
    expect(r.net.calls).toHaveLength(0);
    expect(r.service('settle_course_checkout')).toHaveLength(0);
  });
});
