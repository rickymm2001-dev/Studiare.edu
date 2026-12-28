import { describe, expect, it } from 'vitest';
import type { AuthenticatedUser, CheckoutContext, FunctionEnv } from './billingTypes.ts';
import {
  courseResultUrl,
  courseSessionParams,
  handleCourseEvent,
  handleCreateCourseCheckout,
  type CourseCheckoutDeps,
  type CourseRpcResult,
} from './courseCheckout.ts';

const USER = '11111111-1111-4111-8111-111111111111';
const PRODUCT = '22222222-2222-4222-8222-222222222222';
const ORDER = '33333333-3333-4333-8333-333333333333';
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

/** Una base falsa. Cada función contesta lo que se le programe, y todo llamado queda anotado */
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
const noOrder: CourseRpcResult = { ok: false, status: 400, code: '22023' };

interface StripeCall {
  method: string;
  path: string;
  body: string;
}

/** Un Stripe falso. Cada ruta contesta lo que se le programe */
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

const opened = (extra: Record<string, unknown> = {}) =>
  okData({
    ok: true,
    existing: false,
    order_id: ORDER,
    method: 'card',
    title: 'Mediastino',
    amount_cents: 12000,
    checkout_session_id: null,
    ...extra,
  });

function deps(
  rpc: CourseCheckoutDeps['rpc'],
  stripe: typeof fetch,
  user: AuthenticatedUser | null = { id: USER, email: 'alumno@ejemplo.mx' },
): CourseCheckoutDeps & { lines: string[] } {
  const lines: string[] = [];
  return {
    env: ENV,
    fetch: stripe,
    now: () => Date.parse('2026-12-10T10:00:00Z'),
    log: (line) => lines.push(line),
    authenticate: () => Promise.resolve(user),
    checkoutContext: () =>
      Promise.resolve({ customerId: 'cus_1', oxxoExpiresDays: 3 } as unknown as CheckoutContext),
    linkCustomer: () => Promise.resolve(),
    rpc,
    lines,
  };
}

const post = (body: unknown) =>
  new Request('https://f.ejemplo.mx/create-course-checkout', {
    method: 'POST',
    headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const readJson = async (response: Response) => (await response.json()) as Record<string, unknown>;

describe('courseSessionParams', () => {
  const base = {
    appUrl: APP,
    userId: USER,
    customerId: 'cus_1',
    orderId: ORDER,
    productId: PRODUCT,
    title: 'Mediastino',
    amountCents: 12000,
    oxxoExpiresDays: 3,
    nowMs: Date.parse('2026-12-10T10:00:00Z'),
  } as const;

  it('cobra en centavos de peso, sin descuentos, con la orden en la metadata', () => {
    const p = courseSessionParams({ ...base, method: 'card' });
    expect(p.get('mode')).toBe('payment');
    expect(p.get('line_items[0][price_data][currency]')).toBe('mxn');
    expect(p.get('line_items[0][price_data][unit_amount]')).toBe('12000');
    expect(p.get('line_items[0][quantity]')).toBe('1');
    expect(p.get('metadata[order_id]')).toBe(ORDER);
    expect(p.get('metadata[mode]')).toBe('course');
    expect(p.get('payment_intent_data[metadata][order_id]')).toBe(ORDER);
    expect(p.get('allow_promotion_codes')).toBeNull();
    expect(p.get('allowed_payment_method_types[0]')).toBe('card');
    expect(p.get('expires_at')).not.toBeNull();
    expect(p.get('success_url')).toBe(courseResultUrl(APP, ORDER));
    expect(p.get('cancel_url')).toBe(courseResultUrl(APP, ORDER, 'cancelado'));
  });

  it('OXXO lleva sus días y SPEI su transferencia', () => {
    const oxxo = courseSessionParams({ ...base, method: 'oxxo' });
    expect(oxxo.get('allowed_payment_method_types[0]')).toBe('oxxo');
    expect(oxxo.get('payment_method_options[oxxo][expires_after_days]')).toBe('3');
    expect(oxxo.get('metadata[oxxo_days]')).toBe('3');
    const spei = courseSessionParams({ ...base, method: 'spei' });
    expect(spei.get('allowed_payment_method_types[0]')).toBe('customer_balance');
    expect(spei.get('payment_method_options[customer_balance][bank_transfer][type]')).toBe(
      'mx_bank_transfer',
    );
  });
});

describe('create-course-checkout', () => {
  it('cerrada por omisión. Sin COURSE_STRIPE_HOSTED contesta 503 y no toca la base ni Stripe', async () => {
    for (const hosted of [undefined, 'false', '1']) {
      const db = fakeRpc({});
      const stripe = fakeStripe({});
      const closed = deps(db.rpc, stripe.fetch);
      const { COURSE_STRIPE_HOSTED: _open, ...rest } = ENV;
      closed.env = hosted === undefined ? rest : { ...rest, COURSE_STRIPE_HOSTED: hosted };
      const response = await handleCreateCourseCheckout(
        post({ productId: PRODUCT, method: 'card' }),
        closed,
      );
      expect(response.status).toBe(503);
      expect(db.calls).toHaveLength(0);
      expect(stripe.calls).toHaveLength(0);
    }
  });

  it('sin sesión, 401, y con datos malos, 400, sin tocar la base', async () => {
    const db = fakeRpc({});
    const stripe = fakeStripe({});
    expect(
      (await handleCreateCourseCheckout(post({}), deps(db.rpc, stripe.fetch, null))).status,
    ).toBe(401);
    expect(
      (
        await handleCreateCourseCheckout(
          post({ productId: 'x', method: 'card' }),
          deps(db.rpc, stripe.fetch),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleCreateCourseCheckout(
          post({ productId: PRODUCT, method: 'paypal' }),
          deps(db.rpc, stripe.fetch),
        )
      ).status,
    ).toBe(400);
    expect(db.calls).toHaveLength(0);
  });

  it('quien compra sale del token y el monto de la base, no del cuerpo', async () => {
    const db = fakeRpc({ open_course_order: opened(), attach_checkout_session: okData(true) });
    const stripe = fakeStripe({
      'POST /v1/checkout/sessions': {
        body: {
          id: 'cs_test_1',
          url: 'https://checkout.stripe.com/c/pay/cs_test_1',
          expires_at: 1796000000,
        },
      },
    });
    const response = await handleCreateCourseCheckout(
      post({ productId: PRODUCT, method: 'card', userId: 'otro', amount: 1, amountCents: 1 }),
      deps(db.rpc, stripe.fetch),
    );
    expect(response.status).toBe(200);
    expect(await readJson(response)).toEqual({
      status: 'open',
      orderId: ORDER,
      url: 'https://checkout.stripe.com/c/pay/cs_test_1',
    });
    expect(db.calls[0]).toEqual({
      name: 'open_course_order',
      args: { p_user: USER, p_product: PRODUCT, p_method: 'card' },
    });
    const sent = new URLSearchParams(stripe.calls[0]?.body);
    expect(sent.get('line_items[0][price_data][unit_amount]')).toBe('12000');
    expect(sent.get('client_reference_id')).toBe(USER);
    expect(db.calls[1]?.name).toBe('attach_checkout_session');
    expect(db.calls[1]?.args.p_session).toBe('cs_test_1');
  });

  it('cada motivo de la base tiene su código', async () => {
    for (const [reason, status] of [
      ['unavailable', 404],
      ['no_price', 409],
      ['already_owned', 409],
      ['pending_overlap', 409],
    ] as const) {
      const db = fakeRpc({ open_course_order: okData({ ok: false, reason }) });
      const response = await handleCreateCourseCheckout(
        post({ productId: PRODUCT, method: 'card' }),
        deps(db.rpc, fakeStripe({}).fetch),
      );
      expect(response.status).toBe(status);
      expect((await readJson(response)).error).toBe(reason);
    }
  });

  it('una falla de la base o de Stripe contesta 502 y deja la orden pendiente sin sesión', async () => {
    const down = fakeRpc({ open_course_order: dbError });
    const a = await handleCreateCourseCheckout(
      post({ productId: PRODUCT, method: 'card' }),
      deps(down.rpc, fakeStripe({}).fetch),
    );
    expect(a.status).toBe(502);
    const db = fakeRpc({ open_course_order: opened() });
    const stripe = fakeStripe({
      'POST /v1/checkout/sessions': { status: 500, body: { error: { type: 'api_error' } } },
    });
    const b = await handleCreateCourseCheckout(
      post({ productId: PRODUCT, method: 'card' }),
      deps(db.rpc, stripe.fetch),
    );
    expect(b.status).toBe(502);
    expect(db.calls.map((c) => c.name)).toEqual(['open_course_order']);
  });

  it('si no pudo ligar la sesión, la vence en Stripe', async () => {
    const db = fakeRpc({ open_course_order: opened(), attach_checkout_session: dbError });
    const stripe = fakeStripe({
      'POST /v1/checkout/sessions': {
        body: { id: 'cs_test_9', url: 'https://checkout.stripe.com/x' },
      },
      'POST /v1/checkout/sessions/cs_test_9/expire': { body: { status: 'expired' } },
    });
    const response = await handleCreateCourseCheckout(
      post({ productId: PRODUCT, method: 'card' }),
      deps(db.rpc, stripe.fetch),
    );
    expect(response.status).toBe(502);
    expect(stripe.calls.some((c) => c.path.endsWith('/expire'))).toBe(true);
  });

  describe('con una orden que ya tiene sesión', () => {
    const withSession = (extra: Record<string, unknown> = {}) =>
      opened({ existing: true, checkout_session_id: 'cs_test_old', ...extra });

    it('abierta y del mismo método devuelve la misma dirección', async () => {
      const db = fakeRpc({ open_course_order: withSession() });
      const stripe = fakeStripe({
        'GET /v1/checkout/sessions/cs_test_old': {
          body: { status: 'open', url: 'https://checkout.stripe.com/old' },
        },
      });
      const response = await handleCreateCourseCheckout(
        post({ productId: PRODUCT, method: 'card' }),
        deps(db.rpc, stripe.fetch),
      );
      expect(await readJson(response)).toEqual({
        status: 'open',
        orderId: ORDER,
        url: 'https://checkout.stripe.com/old',
      });
      expect(stripe.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    });

    it('terminada sin pagar es pago en espera y no se cierra', async () => {
      const db = fakeRpc({ open_course_order: withSession({ method: 'oxxo' }) });
      const stripe = fakeStripe({
        'GET /v1/checkout/sessions/cs_test_old': { body: { status: 'complete', url: null } },
      });
      const response = await handleCreateCourseCheckout(
        post({ productId: PRODUCT, method: 'card' }),
        deps(db.rpc, stripe.fetch),
      );
      expect(await readJson(response)).toEqual({
        status: 'pending_payment',
        orderId: ORDER,
        method: 'oxxo',
      });
      expect(db.calls.map((c) => c.name)).toEqual(['open_course_order']);
    });

    describe('transferencia SPEI en espera', () => {
      const completeSpei = {
        'GET /v1/checkout/sessions/cs_test_old': {
          body: {
            status: 'complete',
            payment_status: 'unpaid',
            payment_intent: 'pi_spei',
            url: null,
          },
        },
      };
      const ask = (rpc: CourseCheckoutDeps['rpc'], fetchImpl: typeof fetch, method: string) =>
        handleCreateCourseCheckout(post({ productId: PRODUCT, method }), deps(rpc, fetchImpl));

      it('si pide otro método cancela el cobro, y solo si Stripe contesta canceled cierra y abre otra', async () => {
        const db = fakeRpc({
          open_course_order: [withSession({ method: 'spei' }), opened({ method: 'card' })],
          close_pending_order: okData(true),
          attach_checkout_session: okData(true),
        });
        const stripe = fakeStripe({
          ...completeSpei,
          'POST /v1/payment_intents/pi_spei/cancel': { body: { status: 'canceled' } },
          'POST /v1/checkout/sessions': {
            body: { id: 'cs_test_new', url: 'https://checkout.stripe.com/new' },
          },
        });
        const response = await ask(db.rpc, stripe.fetch, 'card');
        expect((await readJson(response)).url).toBe('https://checkout.stripe.com/new');
        expect(db.calls[1]).toEqual({
          name: 'close_pending_order',
          args: { p_order: ORDER, p_status: 'canceled' },
        });
      });

      it('si pide SPEI otra vez sigue en espera y no cancela nada', async () => {
        const db = fakeRpc({ open_course_order: withSession({ method: 'spei' }) });
        const stripe = fakeStripe(completeSpei);
        const response = await ask(db.rpc, stripe.fetch, 'spei');
        expect((await readJson(response)).status).toBe('pending_payment');
        expect(stripe.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
      });

      it('si la cancelación falla o Stripe contesta otro estado, nada cambia', async () => {
        for (const cancel of [
          { status: 400, body: { error: {} } },
          { body: { status: 'processing' } },
        ]) {
          const db = fakeRpc({ open_course_order: withSession({ method: 'spei' }) });
          const stripe = fakeStripe({
            ...completeSpei,
            'POST /v1/payment_intents/pi_spei/cancel': cancel,
          });
          const response = await ask(db.rpc, stripe.fetch, 'oxxo');
          expect((await readJson(response)).status).toBe('pending_payment');
          expect(db.calls.map((c) => c.name)).toEqual(['open_course_order']);
        }
      });

      it('si el cobro ya estaba cancelado de un intento anterior, cierra y abre otra', async () => {
        const db = fakeRpc({
          open_course_order: [withSession({ method: 'spei' }), opened({ method: 'card' })],
          close_pending_order: okData(true),
          attach_checkout_session: okData(true),
        });
        const stripe = fakeStripe({
          ...completeSpei,
          'POST /v1/payment_intents/pi_spei/cancel': { status: 400, body: { error: {} } },
          'GET /v1/payment_intents/pi_spei': { body: { status: 'canceled' } },
          'POST /v1/checkout/sessions': {
            body: { id: 'cs_test_new', url: 'https://checkout.stripe.com/new' },
          },
        });
        const response = await ask(db.rpc, stripe.fetch, 'card');
        expect((await readJson(response)).url).toBe('https://checkout.stripe.com/new');
        expect(db.calls[1]).toEqual({
          name: 'close_pending_order',
          args: { p_order: ORDER, p_status: 'canceled' },
        });
      });

      it('OXXO en espera no se cancela, la ficha vence sola', async () => {
        const db = fakeRpc({ open_course_order: withSession({ method: 'oxxo' }) });
        const stripe = fakeStripe(completeSpei);
        const response = await ask(db.rpc, stripe.fetch, 'card');
        expect((await readJson(response)).status).toBe('pending_payment');
        expect(stripe.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
      });

      it('si la orden se pagó en ese momento y no se pudo cerrar, sigue en espera', async () => {
        const db = fakeRpc({
          open_course_order: withSession({ method: 'spei' }),
          close_pending_order: okData(false),
        });
        const stripe = fakeStripe({
          ...completeSpei,
          'POST /v1/payment_intents/pi_spei/cancel': { body: { status: 'canceled' } },
        });
        const response = await ask(db.rpc, stripe.fetch, 'card');
        expect((await readJson(response)).status).toBe('pending_payment');
      });
    });

    it('abierta y de otro método, solo se reemplaza si Stripe confirma que expiró', async () => {
      const db = fakeRpc({
        open_course_order: [withSession({ method: 'oxxo' }), opened({ method: 'card' })],
        close_pending_order: okData(true),
        attach_checkout_session: okData(true),
      });
      const stripe = fakeStripe({
        'GET /v1/checkout/sessions/cs_test_old': {
          body: { status: 'open', url: 'https://checkout.stripe.com/old' },
        },
        'POST /v1/checkout/sessions/cs_test_old/expire': { body: { status: 'expired' } },
        'POST /v1/checkout/sessions': {
          body: { id: 'cs_test_new', url: 'https://checkout.stripe.com/new' },
        },
      });
      const response = await handleCreateCourseCheckout(
        post({ productId: PRODUCT, method: 'card' }),
        deps(db.rpc, stripe.fetch),
      );
      expect((await readJson(response)).url).toBe('https://checkout.stripe.com/new');
      expect(db.calls.map((c) => c.name)).toEqual([
        'open_course_order',
        'close_pending_order',
        'open_course_order',
        'attach_checkout_session',
      ]);
      expect(db.calls[1]?.args.p_status).toBe('canceled');
    });

    it('si Stripe no confirma la expiración, la orden no se toca', async () => {
      const db = fakeRpc({ open_course_order: withSession({ method: 'oxxo' }) });
      const stripe = fakeStripe({
        'GET /v1/checkout/sessions/cs_test_old': {
          body: { status: 'open', url: 'https://checkout.stripe.com/old' },
        },
        'POST /v1/checkout/sessions/cs_test_old/expire': { status: 400, body: { error: {} } },
      });
      const response = await handleCreateCourseCheckout(
        post({ productId: PRODUCT, method: 'card' }),
        deps(db.rpc, stripe.fetch),
      );
      expect(response.status).toBe(502);
      expect(db.calls.map((c) => c.name)).toEqual(['open_course_order']);
    });

    it('expirada en Stripe cierra la orden como vencida y abre otra', async () => {
      const db = fakeRpc({
        open_course_order: [withSession(), opened()],
        close_pending_order: okData(true),
        attach_checkout_session: okData(true),
      });
      const stripe = fakeStripe({
        'GET /v1/checkout/sessions/cs_test_old': { body: { status: 'expired' } },
        'POST /v1/checkout/sessions': {
          body: { id: 'cs_test_new', url: 'https://checkout.stripe.com/new' },
        },
      });
      const response = await handleCreateCourseCheckout(
        post({ productId: PRODUCT, method: 'card' }),
        deps(db.rpc, stripe.fetch),
      );
      expect(response.status).toBe(200);
      expect(db.calls[1]).toEqual({
        name: 'close_pending_order',
        args: { p_order: ORDER, p_status: 'expired' },
      });
    });

    it('si no se puede leer la sesión no se decide nada', async () => {
      const db = fakeRpc({ open_course_order: withSession() });
      const stripe = fakeStripe({});
      const response = await handleCreateCourseCheckout(
        post({ productId: PRODUCT, method: 'card' }),
        deps(db.rpc, stripe.fetch),
      );
      expect(response.status).toBe(502);
      expect(db.calls).toHaveLength(1);
    });
  });
});

describe('avisos de Stripe de un curso', () => {
  const session = (
    extra: Record<string, unknown> = {},
    type = 'checkout.session.completed',
    id = 'evt_1',
  ) => ({
    id,
    type,
    created: 1796000000,
    data: {
      object: {
        id: 'cs_test_1',
        payment_status: 'paid',
        payment_intent: 'pi_1',
        amount_total: 12000,
        currency: 'mxn',
        metadata: { mode: 'course', order_id: ORDER, method: 'card' },
        customer_details: { email: 'alumno@ejemplo.mx', name: 'Alumno' },
        ...extra,
      },
    },
  });
  const ctx = (rpc: CourseCheckoutDeps['rpc']) => {
    const lines: string[] = [];
    return {
      env: ENV,
      fetch: fakeStripe({}).fetch,
      now: () => 0,
      log: (l: string) => lines.push(l),
      rpc,
      lines,
    };
  };

  it('un pago con tarjeta liquida la orden con el monto y la moneda de Stripe', async () => {
    const db = fakeRpc({ settle_course_order: okData({ status: 'paid' }) });
    const response = await handleCourseEvent(session(), ctx(db.rpc));
    expect(response?.status).toBe(200);
    const args = db.calls[0]?.args;
    expect(db.calls[0]?.name).toBe('settle_course_order');
    expect(args).toMatchObject({
      p_order: ORDER,
      p_payment_intent: 'pi_1',
      p_amount_cents: 12000,
      p_currency: 'mxn',
      p_event_id: 'evt_1',
    });
    // El aviso guardado no lleva los datos del pagador
    expect(JSON.stringify(args?.p_payload)).not.toContain('alumno@ejemplo.mx');
  });

  it('pagada con Google Pay, anota la billetera después de liquidar para que Mis compras no diga Tarjeta', async () => {
    const db = fakeRpc({
      settle_course_order: okData({ status: 'paid' }),
      record_payment_wallet: okData(1),
    });
    const stripe = fakeStripe({
      'GET /v1/payment_intents/pi_1': {
        body: {
          id: 'pi_1',
          latest_charge: { payment_method_details: { card: { wallet: { type: 'google_pay' } } } },
        },
      },
    });
    const response = await handleCourseEvent(session(), { ...ctx(db.rpc), fetch: stripe.fetch });
    expect(response?.status).toBe(200);
    expect(db.calls.map((c) => c.name)).toEqual(['settle_course_order', 'record_payment_wallet']);
    expect(db.calls[1]?.args).toEqual({ p_payment_intent: 'pi_1', p_wallet: 'google_pay' });
    // Un aviso repetido que la base ya había aplicado no vuelve a buscarla
    const again = fakeRpc({ settle_course_order: okData({ status: 'duplicate' }) });
    const quiet = fakeStripe({});
    await handleCourseEvent(session(), { ...ctx(again.rpc), fetch: quiet.fetch });
    expect(quiet.calls).toHaveLength(0);
  });

  it('completada sin pago (OXXO o SPEI) no da acceso y deja la sesión ligada', async () => {
    const db = fakeRpc({ attach_checkout_session: okData(true) });
    const event = session({
      payment_status: 'unpaid',
      created: 1796000000,
      metadata: { mode: 'course', order_id: ORDER, method: 'oxxo', oxxo_days: '3' },
    });
    const response = await handleCourseEvent(event, ctx(db.rpc));
    expect(response?.status).toBe(200);
    // Después de ligar la sesión pide a la base el correo de la ficha, y nada más
    expect(db.calls.map((c) => c.name)).toEqual([
      'attach_checkout_session',
      'enqueue_course_pending_email',
    ]);
    expect(db.calls[0]?.args.p_expires_at).not.toBeNull();
    expect(db.calls[1]?.args).toEqual({ p_order: ORDER });
  });

  it('si el correo de la ficha falla, el aviso se contesta igual y Stripe no reintenta', async () => {
    const db = fakeRpc({
      attach_checkout_session: okData(true),
      enqueue_course_pending_email: dbError,
    });
    const event = session({
      payment_status: 'unpaid',
      created: 1796000000,
      metadata: { mode: 'course', order_id: ORDER, method: 'spei' },
    });
    const response = await handleCourseEvent(event, ctx(db.rpc));
    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe('Pendiente');
  });

  it('un pago confirmado no pide el correo de la ficha. El de la compra lo encola la base al dar el acceso', async () => {
    const db = fakeRpc({ settle_course_order: okData({ status: 'paid' }) });
    await handleCourseEvent(session(), ctx(db.rpc));
    expect(db.calls.map((c) => c.name)).toEqual(['settle_course_order']);
  });

  it('el pago asíncrono llegado, fallido o vencido cada uno hace lo suyo', async () => {
    const paid = fakeRpc({ settle_course_order: okData({ status: 'paid' }) });
    await handleCourseEvent(
      session({ payment_status: 'paid' }, 'checkout.session.async_payment_succeeded', 'evt_2'),
      ctx(paid.rpc),
    );
    expect(paid.calls[0]?.name).toBe('settle_course_order');
    const failed = fakeRpc({ close_course_order_for_session: okData(true) });
    await handleCourseEvent(
      session({ payment_status: 'unpaid' }, 'checkout.session.async_payment_failed', 'evt_3'),
      ctx(failed.rpc),
    );
    expect(failed.calls[0]).toMatchObject({
      name: 'close_course_order_for_session',
      args: { p_status: 'failed', p_session: 'cs_test_1' },
    });
    const expired = fakeRpc({ close_course_order_for_session: okData(false) });
    const response = await handleCourseEvent(
      session({ payment_status: 'unpaid' }, 'checkout.session.expired', 'evt_4'),
      ctx(expired.rpc),
    );
    expect(response?.status).toBe(200);
    expect(expired.calls[0]?.args.p_status).toBe('expired');
  });

  it('un aviso que no es de un curso sigue su camino de siempre', async () => {
    const db = fakeRpc({});
    expect(await handleCourseEvent(session({ metadata: {} }), ctx(db.rpc))).toBeNull();
    expect(
      await handleCourseEvent(session({ metadata: { mode: 'pass' } }), ctx(db.rpc)),
    ).toBeNull();
    expect(
      await handleCourseEvent(
        { id: 'evt_5', type: 'invoice.paid', data: { object: {} } },
        ctx(db.rpc),
      ),
    ).toBeNull();
    expect(db.calls).toHaveLength(0);
  });

  it('una orden sin id válido se contesta 200 sin llamar a la base', async () => {
    const db = fakeRpc({});
    const response = await handleCourseEvent(
      session({ metadata: { mode: 'course', order_id: 'x' } }),
      ctx(db.rpc),
    );
    expect(response?.status).toBe(200);
    expect(db.calls).toHaveLength(0);
  });

  it('una orden que no existe es un estado final, 200, y una falla de la base es 500', async () => {
    const gone = await handleCourseEvent(
      session(),
      ctx(fakeRpc({ settle_course_order: noOrder }).rpc),
    );
    expect(gone?.status).toBe(200);
    const down = await handleCourseEvent(
      session(),
      ctx(fakeRpc({ settle_course_order: dbError }).rpc),
    );
    expect(down?.status).toBe(500);
    const thrown = await handleCourseEvent(
      session(),
      ctx(() => Promise.reject(new Error('red'))),
    );
    expect(thrown?.status).toBe(500);
  });

  it('el registro no lleva correos, nombres ni llaves', async () => {
    const env = ctx(fakeRpc({ settle_course_order: okData({ status: 'amount_mismatch' }) }).rpc);
    await handleCourseEvent(session(), env);
    const down = ctx(fakeRpc({ settle_course_order: dbError }).rpc);
    await handleCourseEvent(session(), down);
    const all = [...env.lines, ...down.lines].join(' ');
    expect(all).not.toContain('alumno@ejemplo.mx');
    expect(all).not.toContain('sk_test');
    expect(all).not.toContain('Alumno');
  });

  describe('reembolsos y contracargos', () => {
    const charge = (extra: Record<string, unknown> = {}) => ({
      id: 'evt_r',
      type: 'charge.refunded',
      data: {
        object: {
          id: 'ch_1',
          payment_intent: 'pi_1',
          refunded: true,
          amount: 12000,
          amount_refunded: 12000,
          metadata: {},
          ...extra,
        },
      },
    });

    it('un reembolso total revoca el acceso por la orden del cobro', async () => {
      const db = fakeRpc({
        course_order_of_intent: okData({ order_id: ORDER, amount_cents: 12000 }),
        reverse_course_order: okData({ status: 'refunded' }),
      });
      const response = await handleCourseEvent(charge(), ctx(db.rpc));
      expect(response?.status).toBe(200);
      expect(db.calls[1]).toMatchObject({
        name: 'reverse_course_order',
        args: { p_order: ORDER, p_reason: 'refund', p_event_id: 'evt_r', p_payment_intent: 'pi_1' },
      });
    });

    it('si la orden ya no existe, el reembolso total reversa la comisión por el cobro', async () => {
      const db = fakeRpc({
        course_order_of_intent: okData(null),
        commission_reverse_by_intent: okData(1),
      });
      const response = await handleCourseEvent(charge(), ctx(db.rpc));
      expect(response).toBeNull();
      expect(db.calls[1]).toMatchObject({
        name: 'commission_reverse_by_intent',
        args: { p_intent: 'pi_1', p_reason: 'refund' },
      });
      // Un reembolso parcial sin orden no toca el libro
      const partial = fakeRpc({ course_order_of_intent: okData(null) });
      await handleCourseEvent(charge({ refunded: false }), ctx(partial.rpc));
      expect(partial.calls.map((c) => c.name)).toEqual(['course_order_of_intent']);
    });

    it('si la orden del aviso ya no existe en la base, reversa por el cobro', async () => {
      const db = fakeRpc({
        course_order_of_intent: okData(null),
        reverse_course_order: noOrder,
        commission_reverse_by_intent: okData(1),
      });
      await handleCourseEvent(
        charge({ metadata: { mode: 'course', order_id: ORDER } }),
        ctx(db.rpc),
      );
      expect(db.calls.map((c) => c.name)).toEqual([
        'course_order_of_intent',
        'reverse_course_order',
        'commission_reverse_by_intent',
      ]);
    });

    it('si la reversa de la comisión falla, el aviso se reintenta', async () => {
      const db = fakeRpc({
        course_order_of_intent: okData(null),
        commission_reverse_by_intent: dbError,
      });
      const response = await handleCourseEvent(charge(), ctx(db.rpc));
      expect(response?.status).toBe(500);
    });

    it('uno parcial solo deja un incidente', async () => {
      const db = fakeRpc({
        course_order_of_intent: okData({ order_id: ORDER, amount_cents: 12000 }),
        record_order_incident: okData(1),
      });
      await handleCourseEvent(charge({ refunded: false, amount_refunded: 500 }), ctx(db.rpc));
      expect(db.calls.map((c) => c.name)).toEqual([
        'course_order_of_intent',
        'record_order_incident',
      ]);
      expect(db.calls[1]?.args.p_kind).toBe('partial_refund');
    });

    it('si el aviso llega antes que el pago, la metadata del cobro dice la orden', async () => {
      const db = fakeRpc({
        course_order_of_intent: okData(null),
        reverse_course_order: okData({ status: 'refunded' }),
      });
      await handleCourseEvent(
        charge({ metadata: { mode: 'course', order_id: ORDER } }),
        ctx(db.rpc),
      );
      expect(db.calls[1]?.name).toBe('reverse_course_order');
    });

    it('el reembolso de un segundo cobro, hallado por metadata, manda su propio cobro a la base', async () => {
      const db = fakeRpc({
        course_order_of_intent: okData(null),
        reverse_course_order: okData({ status: 'paid', revoked: 0, extra: true }),
      });
      const response = await handleCourseEvent(
        charge({ payment_intent: 'pi_2', metadata: { mode: 'course', order_id: ORDER } }),
        ctx(db.rpc),
      );
      expect(response?.status).toBe(200);
      expect(db.calls[1]?.args.p_payment_intent).toBe('pi_2');
    });

    it('un cobro que no es de un curso sigue su camino', async () => {
      const db = fakeRpc({ course_order_of_intent: okData(null) });
      expect(await handleCourseEvent(charge(), ctx(db.rpc))).toBeNull();
    });

    const dispute = (extra: Record<string, unknown> = {}, type = 'charge.dispute.closed') => ({
      id: 'evt_d',
      type,
      data: {
        object: {
          id: 'dp_1',
          payment_intent: 'pi_1',
          status: 'lost',
          amount: 12000,
          reason: 'fraudulent',
          ...extra,
        },
      },
    });

    it('un contracargo perdido revoca, y uno abierto, ganado o parcial no quita el acceso', async () => {
      const lost = fakeRpc({
        course_order_of_intent: okData({ order_id: ORDER, amount_cents: 12000 }),
        record_course_dispute: okData({ status: 'lost' }),
        reverse_course_order: okData({ status: 'disputed' }),
      });
      await handleCourseEvent(dispute(), ctx(lost.rpc));
      expect(lost.calls[1]).toMatchObject({
        name: 'record_course_dispute',
        args: { p_kind: 'lost', p_dispute: 'dp_1' },
      });
      expect(lost.calls[2]).toMatchObject({
        name: 'reverse_course_order',
        args: { p_reason: 'chargeback', p_payment_intent: 'pi_1' },
      });
      const won = fakeRpc({
        course_order_of_intent: okData({ order_id: ORDER, amount_cents: 12000 }),
        record_course_dispute: okData({ status: 'won', restored: true }),
      });
      const wonResponse = await handleCourseEvent(dispute({ status: 'won' }), ctx(won.rpc));
      expect(wonResponse?.status).toBe(200);
      // Ganada solo se anota y la base regresa la orden a pagada. Nunca se llama a la reversa
      expect(won.calls.map((c) => c.name)).toEqual([
        'course_order_of_intent',
        'record_course_dispute',
      ]);
      expect(won.calls[1]?.args.p_kind).toBe('won');
      // Cerrada sin perder (consulta cerrada o prevenida) también regresa la orden a pagada, como una ganada
      for (const closed of ['warning_closed', 'prevented']) {
        const quiet = fakeRpc({
          course_order_of_intent: okData({ order_id: ORDER, amount_cents: 12000 }),
          record_course_dispute: okData({ status: 'closed' }),
        });
        const reply = await handleCourseEvent(dispute({ status: closed }), ctx(quiet.rpc));
        expect(reply?.status).toBe(200);
        expect(quiet.calls.map((c) => c.name)).toEqual([
          'course_order_of_intent',
          'record_course_dispute',
        ]);
        expect(quiet.calls[1]?.args).toMatchObject({
          p_kind: 'closed',
          p_detail: { status: closed },
        });
      }
      // Otros cierres (por ejemplo charge_refunded) no hacen nada aquí
      const other = fakeRpc({});
      expect(
        await handleCourseEvent(dispute({ status: 'charge_refunded' }), ctx(other.rpc)),
      ).toBeNull();
      const open = fakeRpc({
        course_order_of_intent: okData({ order_id: ORDER, amount_cents: 12000 }),
        record_course_dispute: okData({ status: 'opened' }),
      });
      const created = await handleCourseEvent(dispute({}, 'charge.dispute.created'), ctx(open.rpc));
      expect(created?.status).toBe(200);
      // Abrir no cambia el acceso. Solo se anota y la base deja el aviso al admin
      expect(open.calls.map((c) => c.name)).toEqual([
        'course_order_of_intent',
        'record_course_dispute',
      ]);
      // El estado viaja para que la base solo marque la orden con needs_response o under_review
      expect(open.calls[1]?.args).toMatchObject({
        p_kind: 'opened',
        p_payment_intent: 'pi_1',
        p_detail: { status: 'lost' },
      });
      const partial = fakeRpc({
        course_order_of_intent: okData({ order_id: ORDER, amount_cents: 12000 }),
        record_course_dispute: okData({ status: 'partial_lost' }),
        record_order_incident: okData(2),
      });
      await handleCourseEvent(dispute({ amount: 5000 }), ctx(partial.rpc));
      // Una perdida parcial sale de la disputa por la misma ruta y deja el incidente, sin revocar nada
      expect(partial.calls.map((c) => c.name)).toEqual([
        'course_order_of_intent',
        'record_course_dispute',
        'record_order_incident',
      ]);
      expect(partial.calls[1]?.args.p_kind).toBe('partial_lost');
      expect(partial.calls[2]?.args.p_kind).toBe('partial_chargeback');
    });

    const refundEvent = (status: string, type = 'refund.updated') => ({
      id: 'evt_r',
      type,
      data: {
        object: {
          id: 're_123456',
          payment_intent: 'pi_1',
          status,
          failure_reason: 'lost_or_stolen_card',
        },
      },
    });

    it('un reembolso fallido o cancelado reinicia la solicitud, y uno pendiente o exitoso no hace nada', async () => {
      for (const [type, status] of [
        ['refund.updated', 'failed'],
        ['refund.failed', 'failed'],
        ['charge.refund.updated', 'canceled'],
      ] as const) {
        const db = fakeRpc({
          course_order_of_intent: okData({ order_id: ORDER, amount_cents: 12000 }),
          record_course_refund_failure: okData({ status: 'reset' }),
        });
        const reply = await handleCourseEvent(refundEvent(status, type), ctx(db.rpc));
        expect(reply?.status).toBe(200);
        expect(db.calls[1]).toMatchObject({
          name: 'record_course_refund_failure',
          args: { p_order: ORDER, p_refund: 're_123456', p_status: status },
        });
      }
      for (const status of ['pending', 'succeeded', 'requires_action']) {
        const db = fakeRpc({});
        expect(await handleCourseEvent(refundEvent(status), ctx(db.rpc))).toBeNull();
        expect(db.calls).toHaveLength(0);
      }
      // Un reembolso que no es de un curso sigue su camino
      const none = fakeRpc({ course_order_of_intent: okData(null) });
      expect(await handleCourseEvent(refundEvent('failed'), ctx(none.rpc))).toBeNull();
      // Un fallo de la base se reintenta
      const broken = fakeRpc({
        course_order_of_intent: okData({ order_id: ORDER, amount_cents: 12000 }),
        record_course_refund_failure: dbError,
      });
      expect((await handleCourseEvent(refundEvent('failed'), ctx(broken.rpc)))?.status).toBe(500);
    });

    it('si el cobro no está en la base, se lee en Stripe y su metadata decide', async () => {
      const db = fakeRpc({
        course_order_of_intent: okData(null),
        record_course_dispute: okData({ status: 'lost' }),
        reverse_course_order: okData({ status: 'disputed' }),
      });
      const stripe = fakeStripe({
        'GET /v1/payment_intents/pi_1': {
          body: { metadata: { mode: 'course', order_id: ORDER }, amount_received: 12000 },
        },
      });
      const response = await handleCourseEvent(dispute(), { ...ctx(db.rpc), fetch: stripe.fetch });
      expect(response?.status).toBe(200);
      expect(db.calls.map((c) => c.name)).toEqual([
        'course_order_of_intent',
        'record_course_dispute',
        'reverse_course_order',
      ]);
      const failing = await handleCourseEvent(dispute(), {
        ...ctx(fakeRpc({ course_order_of_intent: okData(null) }).rpc),
        fetch: fakeStripe({}).fetch,
      });
      expect(failing?.status).toBe(500);
    });
  });
});
