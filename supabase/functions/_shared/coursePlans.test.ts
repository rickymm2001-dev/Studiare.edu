import { describe, expect, it } from 'vitest';
import type { AuthenticatedUser, CheckoutContext, FunctionEnv } from './billingTypes.ts';
import type { CourseRpcResult } from './courseCheckout.ts';
import {
  handleCoursePlanEvent,
  handleCreatePlanCheckout,
  openCoursePlanPortal,
  planNoticeText,
  planSessionParams,
  planStatusOf,
  type PlanCheckoutDeps,
} from './coursePlans.ts';

const USER = '11111111-1111-4111-8111-111111111111';
const PRODUCT = '22222222-2222-4222-8222-222222222222';
const APP = 'https://app.ejemplo.mx';
const ENV: FunctionEnv = {
  STRIPE_SECRET_KEY: 'sk_test_falsa',
  APP_URL: APP,
  STRIPE_PORTAL_CONFIG_COURSE_PLAN: 'bpc_plan',
};
const NOW = Date.parse('2026-12-10T10:00:00Z') / 1000;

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
    if (!list) return Promise.resolve({ ok: true, data: { status: 'granted' } });
    const next = list.length > 1 ? list.shift() : list[0];
    return Promise.resolve(next ?? { ok: true, data: null });
  };
  return { rpc, calls };
}

const okData = (data: unknown): CourseRpcResult => ({ ok: true, data });
const dbError: CourseRpcResult = { ok: false, status: 500, code: 'XX000' };
const badData: CourseRpcResult = { ok: false, status: 400, code: '22023' };

interface StripeCall {
  method: string;
  path: string;
  body: string;
  idempotency: string | null;
}

function fakeStripe(routes: Record<string, { status?: number; body: unknown }>) {
  const calls: StripeCall[] = [];
  const impl = (
    input: unknown,
    init?: { method?: string; body?: unknown; headers?: Record<string, string> },
  ): Promise<Response> => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    calls.push({
      method,
      path: url.pathname,
      body: init?.body instanceof URLSearchParams ? init.body.toString() : '',
      idempotency: init?.headers?.['idempotency-key'] ?? null,
    });
    const route = routes[`${method} ${url.pathname}`];
    if (!route) return Promise.resolve(new Response('{}', { status: 404 }));
    return Promise.resolve(
      new Response(JSON.stringify(route.body), { status: route.status ?? 200 }),
    );
  };
  return { fetch: impl as unknown as typeof fetch, calls };
}

const OPEN_OK = okData({
  ok: true,
  product_id: PRODUCT,
  plan: 'pro',
  billing: 'month',
  stripe_price_id: 'price_pro_mes',
  amount_cents: 25000,
});
const PRICE_OK = {
  active: true,
  currency: 'mxn',
  unit_amount: 25000,
  recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
  product: { active: true, metadata: { studiare_plan: 'pro' } },
};

function deps(
  rpc: PlanCheckoutDeps['rpc'],
  stripe: typeof fetch,
  user: AuthenticatedUser | null = { id: USER, email: 'alumno@ejemplo.mx' },
): PlanCheckoutDeps & { lines: string[] } {
  const lines: string[] = [];
  return {
    env: ENV,
    fetch: stripe,
    now: () => NOW * 1000,
    log: (line) => lines.push(line),
    authenticate: () => Promise.resolve(user),
    checkoutContext: () => Promise.resolve({ customerId: 'cus_1' } as unknown as CheckoutContext),
    linkCustomer: () => Promise.resolve(),
    rpc,
    lines,
  };
}

const post = (body: unknown) =>
  new Request('https://f.ejemplo.mx/create-plan-checkout', {
    method: 'POST',
    headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('planSessionParams', () => {
  const params = planSessionParams({
    appUrl: APP,
    userId: USER,
    customerId: 'cus_1',
    productId: PRODUCT,
    plan: 'pro',
    billing: 'month',
    stripePriceId: 'price_pro_mes',
    expiresAt: 1_800_000_000,
  });

  it('es una suscripción con el Price de la base, solo tarjeta y sin monto propio', () => {
    expect(params.get('mode')).toBe('subscription');
    expect(params.get('line_items[0][price]')).toBe('price_pro_mes');
    expect(params.get('payment_method_types[0]')).toBe('card');
    expect(
      [...params.keys()].some((key) => key.includes('unit_amount') || key.includes('price_data')),
    ).toBe(false);
    expect(params.has('allow_promotion_codes')).toBe(false);
    expect(params.has('discounts[0][coupon]')).toBe(false);
    expect(params.has('subscription_data[trial_period_days]')).toBe(false);
  });

  it('marca la sesión y la suscripción con course_plan y el alumno', () => {
    for (const prefix of ['metadata', 'subscription_data[metadata]']) {
      expect(params.get(`${prefix}[mode]`)).toBe('course_plan');
      expect(params.get(`${prefix}[user_id]`)).toBe(USER);
      expect(params.get(`${prefix}[plan]`)).toBe('pro');
      expect(params.get(`${prefix}[product_id]`)).toBe(PRODUCT);
    }
    expect(params.get('success_url')).toBe(`${APP}/mis-cursos?suscripcion=ok`);
    expect(params.get('cancel_url')).toBe(`${APP}/mis-cursos?suscripcion=cancelado`);
  });

  it('avisa que se renueva solo, sin cifras', () => {
    expect(planNoticeText('month')).toContain('cada mes');
    expect(planNoticeText('year')).toContain('cada año');
    expect(planNoticeText('month')).not.toMatch(/\$|\d/);
  });
});

describe('handleCreatePlanCheckout', () => {
  it('abre la sesión con el Price de la base después de comprobarlo en Stripe', async () => {
    const stripe = fakeStripe({
      'GET /v1/prices/price_pro_mes': { body: PRICE_OK },
      'POST /v1/checkout/sessions': {
        body: { id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' },
      },
    });
    const { rpc, calls } = fakeRpc({ open_plan_checkout: OPEN_OK });
    const response = await handleCreatePlanCheckout(
      post({ productId: PRODUCT, billing: 'month', amount: 1, priceId: 'price_otro' }),
      deps(rpc, stripe.fetch),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'open',
      url: 'https://checkout.stripe.com/c/pay/cs_1',
    });
    expect(calls[0]).toEqual({
      name: 'open_plan_checkout',
      args: { p_user: USER, p_product: PRODUCT, p_billing: 'month' },
    });
    const session = stripe.calls.find((call) => call.method === 'POST');
    expect(session?.body).toContain('line_items%5B0%5D%5Bprice%5D=price_pro_mes');
    expect(session?.body).not.toContain('price_otro');
    // La sesión vence en 35 a 65 minutos y la llave de idempotencia es la de este alumno, plan y periodo
    const expires = Number(new URLSearchParams(session?.body).get('expires_at'));
    expect(expires - NOW).toBeGreaterThanOrEqual(35 * 60);
    expect(expires - NOW).toBeLessThanOrEqual(65 * 60);
    expect(session?.idempotency).toContain(`studiare-plan-${USER}-pro-month-cus_1-`);
  });

  it.each([
    ['monto distinto', { ...PRICE_OK, unit_amount: 100 }],
    ['archivado', { ...PRICE_OK, active: false }],
    ['otro intervalo', { ...PRICE_OK, recurring: { interval: 'year', interval_count: 1 } }],
    ['otra moneda', { ...PRICE_OK, currency: 'usd' }],
    ['no recurrente', { ...PRICE_OK, recurring: null }],
    [
      'uso medido',
      { ...PRICE_OK, recurring: { interval: 'month', interval_count: 1, usage_type: 'metered' } },
    ],
    [
      'con prueba gratis',
      {
        ...PRICE_OK,
        recurring: { interval: 'month', interval_count: 1, trial_period_days: 7 },
      },
    ],
    [
      'producto de otro plan',
      { ...PRICE_OK, product: { active: true, metadata: { studiare_plan: 'plus' } } },
    ],
    ['producto sin marca', { ...PRICE_OK, product: { active: true, metadata: {} } }],
    [
      'producto archivado',
      { ...PRICE_OK, product: { active: false, metadata: { studiare_plan: 'pro' } } },
    ],
  ])('no abre nada si el Price de Stripe no cuadra con la base (%s)', async (_name, price) => {
    const stripe = fakeStripe({
      'GET /v1/prices/price_pro_mes': { body: price },
      'POST /v1/checkout/sessions': { body: { id: 'cs_1', url: 'https://checkout.stripe.com/x' } },
    });
    const { rpc } = fakeRpc({ open_plan_checkout: OPEN_OK });
    const response = await handleCreatePlanCheckout(
      post({ productId: PRODUCT, billing: 'month' }),
      deps(rpc, stripe.fetch),
    );
    expect(response.status).toBe(502);
    expect(stripe.calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('pasa las razones de la base y rechaza lo que no es válido', async () => {
    const stripe = fakeStripe({});
    for (const [reason, status] of [
      ['unavailable', 404],
      ['no_price', 409],
      ['already_subscribed', 409],
    ] as const) {
      const { rpc } = fakeRpc({ open_plan_checkout: okData({ ok: false, reason }) });
      const response = await handleCreatePlanCheckout(
        post({ productId: PRODUCT, billing: 'year' }),
        deps(rpc, stripe.fetch),
      );
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error: reason });
    }
    const { rpc } = fakeRpc({});
    expect(
      (
        await handleCreatePlanCheckout(
          post({ productId: 'x', billing: 'month' }),
          deps(rpc, stripe.fetch),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleCreatePlanCheckout(
          post({ productId: PRODUCT, billing: 'week' }),
          deps(rpc, stripe.fetch),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleCreatePlanCheckout(
          post({ productId: PRODUCT, billing: 'month' }),
          deps(rpc, stripe.fetch, null),
        )
      ).status,
    ).toBe(401);
  });
});

const meta = { mode: 'course_plan', user_id: USER, plan: 'pro' };
const event = (type: string, object: unknown, created = NOW) => ({
  id: `evt_${type.replaceAll('.', '_')}_${String(created)}`,
  type,
  created,
  data: { object },
});
const invoice = (extra: Record<string, unknown> = {}) => ({
  id: 'in_1',
  amount_paid: 25000,
  currency: 'mxn',
  customer: 'cus_1',
  status_transitions: { paid_at: NOW },
  parent: { subscription_details: { subscription: 'sub_1', metadata: meta } },
  lines: {
    data: [
      {
        period: { start: NOW, end: NOW + 30 * 86400 },
        pricing: { price_details: { price: 'price_pro_mes' } },
      },
    ],
  },
  ...extra,
});
const webhookDeps = (
  rpc: PlanCheckoutDeps['rpc'],
  stripe: ReturnType<typeof fakeStripe> = fakeStripe({}),
) => {
  const lines: string[] = [];
  return {
    env: ENV,
    fetch: stripe.fetch,
    now: () => NOW * 1000,
    log: (line: string) => lines.push(line),
    rpc,
    lines,
  };
};

describe('handleCoursePlanEvent', () => {
  it('el alta crea la suscripción sin dar acceso', async () => {
    const { rpc, calls } = fakeRpc({ course_subscription_open: okData({ status: 'opened' }) });
    const response = await handleCoursePlanEvent(
      event('checkout.session.completed', {
        id: 'cs_1',
        subscription: 'sub_1',
        customer: 'cus_1',
        metadata: meta,
      }),
      webhookDeps(rpc),
    );
    expect(response?.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.name).toBe('course_subscription_open');
    expect(calls[0]?.args).toMatchObject({
      p_ref: 'sub_1',
      p_user: USER,
      p_plan: 'pro',
      p_customer: 'cus_1',
    });
  });

  it('el pago de la factura da el acceso con el periodo de sus líneas', async () => {
    const { rpc, calls } = fakeRpc({ course_subscription_paid: okData({ status: 'granted' }) });
    const response = await handleCoursePlanEvent(
      event('invoice.paid', invoice()),
      webhookDeps(rpc),
    );
    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe('granted');
    expect(calls[0]?.args).toMatchObject({
      p_ref: 'sub_1',
      p_invoice: 'in_1',
      p_amount_cents: 25000,
      p_currency: 'mxn',
      p_user: USER,
      p_plan: 'pro',
      p_period_start: new Date(NOW * 1000).toISOString(),
      p_period_end: new Date((NOW + 30 * 86400) * 1000).toISOString(),
    });
  });

  it('la renovación es otra factura, y un aviso repetido contesta 200 sin insistir', async () => {
    const { rpc, calls } = fakeRpc({
      course_subscription_paid: [okData({ status: 'granted' }), okData({ status: 'duplicate' })],
    });
    const second = invoice({
      id: 'in_2',
      lines: {
        data: [
          {
            period: { start: NOW + 30 * 86400, end: NOW + 60 * 86400 },
            price: { id: 'price_pro_mes' },
          },
        ],
      },
    });
    const renewal = await handleCoursePlanEvent(
      event('invoice.paid', second, NOW + 30 * 86400),
      webhookDeps(rpc),
    );
    const repeated = await handleCoursePlanEvent(
      event('invoice.paid', second, NOW + 30 * 86400),
      webhookDeps(rpc),
    );
    expect(renewal?.status).toBe(200);
    expect(repeated?.status).toBe(200);
    expect(await repeated?.text()).toBe('duplicate');
    expect(calls[0]?.args.p_invoice).toBe('in_2');
  });

  it('entiende la factura en la forma anterior de Stripe', async () => {
    const { rpc, calls } = fakeRpc({});
    const legacy = invoice({
      parent: undefined,
      subscription: 'sub_1',
      subscription_details: { metadata: meta },
    });
    const response = await handleCoursePlanEvent(event('invoice.paid', legacy), webhookDeps(rpc));
    expect(response?.status).toBe(200);
    expect(calls[0]?.args.p_ref).toBe('sub_1');
  });

  it('una factura sin la marca solo es de un plan si la base ya conoce la suscripción', async () => {
    const bare = invoice({ parent: { subscription_details: { subscription: 'sub_enarm' } } });
    const stranger = fakeRpc({ course_subscription_exists: okData(false) });
    const enarmSub = fakeStripe({
      'GET /v1/subscriptions/sub_enarm': {
        body: { id: 'sub_enarm', metadata: { mode: 'subscription' } },
      },
    });
    expect(
      await handleCoursePlanEvent(event('invoice.paid', bare), webhookDeps(stranger.rpc, enarmSub)),
    ).toBeNull();
    expect(stranger.calls.map((call) => call.name)).toEqual(['course_subscription_exists']);
    const known = fakeRpc({ course_subscription_exists: okData(true) });
    const response = await handleCoursePlanEvent(
      event('invoice.paid', bare),
      webhookDeps(known.rpc),
    );
    expect(response?.status).toBe(200);
    expect(known.calls.map((call) => call.name)).toEqual([
      'course_subscription_exists',
      'course_subscription_paid',
    ]);
  });

  it('una factura de plan sin marca que la base no conoce se decide por la suscripción de Stripe', async () => {
    const bare = invoice({ parent: { subscription_details: { subscription: 'sub_nueva' } } });
    const stripe = fakeStripe({
      'GET /v1/subscriptions/sub_nueva': {
        body: {
          id: 'sub_nueva',
          metadata: meta,
          items: { data: [{ price: { id: 'price_pro_mes' } }] },
        },
      },
    });
    const { rpc, calls } = fakeRpc({ course_subscription_exists: okData(false) });
    const response = await handleCoursePlanEvent(
      event('invoice.paid', bare),
      webhookDeps(rpc, stripe),
    );
    expect(response?.status).toBe(200);
    expect(calls.map((call) => call.name)).toEqual([
      'course_subscription_exists',
      'course_subscription_paid',
    ]);
    expect(calls[1]?.args).toMatchObject({
      p_ref: 'sub_nueva',
      p_user: USER,
      p_plan: 'pro',
      p_price: 'price_pro_mes',
    });
  });

  it('si no se puede leer la suscripción contesta 500 y no deja pasar la factura al camino del ENARM', async () => {
    const bare = invoice({ parent: { subscription_details: { subscription: 'sub_x' } } });
    const { rpc, calls } = fakeRpc({ course_subscription_exists: okData(false) });
    const response = await handleCoursePlanEvent(
      event('invoice.paid', bare),
      webhookDeps(rpc, fakeStripe({})),
    );
    expect(response?.status).toBe(500);
    expect(calls.map((call) => call.name)).toEqual(['course_subscription_exists']);
  });

  it('manda a la base el Price de la línea, nuevo o anterior, y la hora del aviso', async () => {
    const { rpc, calls } = fakeRpc({});
    await handleCoursePlanEvent(
      event(
        'invoice.paid',
        invoice({
          lines: {
            data: [
              {
                period: { start: NOW, end: NOW + 30 * 86400 },
                pricing: { price_details: { price: 'price_nuevo', product: 'prod_1' } },
              },
            ],
          },
        }),
      ),
      webhookDeps(rpc),
    );
    await handleCoursePlanEvent(
      event(
        'invoice.paid',
        invoice({
          id: 'in_2',
          lines: {
            data: [{ period: { start: NOW, end: NOW + 30 * 86400 }, price: { id: 'price_viejo' } }],
          },
        }),
        NOW + 5,
      ),
      webhookDeps(rpc),
    );
    expect(calls.map((call) => call.args.p_price)).toEqual(['price_nuevo', 'price_viejo']);
    expect(calls[0]?.args.p_event_at).toBe(new Date(NOW * 1000).toISOString());
  });

  it('si la línea no trae el Price lo lee de la suscripción', async () => {
    const stripe = fakeStripe({
      'GET /v1/subscriptions/sub_1': {
        body: { id: 'sub_1', metadata: meta, items: { data: [{ price: { id: 'price_leido' } }] } },
      },
    });
    const { rpc, calls } = fakeRpc({});
    await handleCoursePlanEvent(
      event(
        'invoice.paid',
        invoice({ lines: { data: [{ period: { start: NOW, end: NOW + 86400 } }] } }),
      ),
      webhookDeps(rpc, stripe),
    );
    expect(calls[0]?.args.p_price).toBe('price_leido');
  });

  it('un pago sin acceso (precio ajeno, segunda suscripción) se registra y contesta 200', async () => {
    for (const status of ['bad_price', 'second_subscription', 'ended']) {
      const { rpc } = fakeRpc({ course_subscription_paid: okData({ status }) });
      const context = webhookDeps(rpc);
      const response = await handleCoursePlanEvent(event('invoice.paid', invoice()), context);
      expect(response?.status).toBe(200);
      expect(await response?.text()).toBe(status);
      expect(context.lines.join(' ')).toContain(status);
    }
  });

  it('un reembolso total de la factura de un plan quita el acceso de ese periodo', async () => {
    const stripe = fakeStripe({
      'GET /v1/invoice_payments': { body: { data: [{ invoice: 'in_1' }] } },
    });
    const { rpc, calls } = fakeRpc({
      course_subscription_reverse_invoice: okData({ status: 'reversed', revoked: 2 }),
    });
    const response = await handleCoursePlanEvent(
      event('charge.refunded', { id: 'ch_1', refunded: true, payment_intent: 'pi_1' }),
      webhookDeps(rpc, stripe),
    );
    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe('reversed');
    expect(stripe.calls[0]?.body).toBe('');
    expect(calls[0]).toMatchObject({
      name: 'course_subscription_reverse_invoice',
      args: { p_invoice: 'in_1', p_kind: 'refund' },
    });
  });

  it('un contracargo abierto avisa y uno perdido quita el acceso. Uno ganado no hace nada', async () => {
    const route = { 'GET /v1/invoice_payments': { body: { data: [{ invoice: 'in_1' }] } } };
    const opened = fakeRpc({ course_subscription_reverse_invoice: okData({ status: 'noted' }) });
    await handleCoursePlanEvent(
      event('charge.dispute.created', {
        id: 'dp_1',
        payment_intent: 'pi_1',
        reason: 'fraudulent',
        status: 'needs_response',
      }),
      webhookDeps(opened.rpc, fakeStripe(route)),
    );
    expect(opened.calls[0]?.args).toMatchObject({ p_kind: 'dispute_opened' });
    const lost = fakeRpc({ course_subscription_reverse_invoice: okData({ status: 'reversed' }) });
    await handleCoursePlanEvent(
      event('charge.dispute.closed', { id: 'dp_1', payment_intent: 'pi_1', status: 'lost' }),
      webhookDeps(lost.rpc, fakeStripe(route)),
    );
    expect(lost.calls[0]?.args).toMatchObject({ p_kind: 'chargeback' });
    const won = fakeRpc({});
    expect(
      await handleCoursePlanEvent(
        event('charge.dispute.closed', { id: 'dp_1', payment_intent: 'pi_1', status: 'won' }),
        webhookDeps(won.rpc, fakeStripe(route)),
      ),
    ).toBeNull();
    expect(won.calls).toHaveLength(0);
  });

  it('un cobro que no es de una factura de plan sigue su camino sin tocar el registro de avisos', async () => {
    const stripe = fakeStripe({ 'GET /v1/invoice_payments': { body: { data: [] } } });
    const none = fakeRpc({});
    expect(
      await handleCoursePlanEvent(
        event('charge.refunded', { id: 'ch_2', refunded: true, payment_intent: 'pi_2' }),
        webhookDeps(none.rpc, stripe),
      ),
    ).toBeNull();
    expect(none.calls).toHaveLength(0);
    const other = fakeRpc({ course_subscription_reverse_invoice: okData({ status: 'not_found' }) });
    expect(
      await handleCoursePlanEvent(
        event('charge.refunded', { id: 'ch_3', refunded: true, payment_intent: 'pi_3' }),
        webhookDeps(
          other.rpc,
          fakeStripe({
            'GET /v1/invoice_payments': { body: { data: [{ invoice: 'in_enarm' }] } },
            'GET /v1/invoices/in_enarm': {
              body: {
                id: 'in_enarm',
                parent: { subscription_details: { subscription: 'sub_enarm' } },
              },
            },
            'GET /v1/subscriptions/sub_enarm': { body: { id: 'sub_enarm', metadata: {} } },
          }),
        ),
      ),
    ).toBeNull();
    // Un reembolso parcial no se toca
    expect(
      await handleCoursePlanEvent(
        event('charge.refunded', { id: 'ch_4', refunded: false, payment_intent: 'pi_4' }),
        webhookDeps(none.rpc, stripe),
      ),
    ).toBeNull();
  });

  it('un reembolso de una factura de plan que la base aún no conoce contesta 500 para que Stripe reintente', async () => {
    const unknown = fakeRpc({
      course_subscription_reverse_invoice: okData({ status: 'not_found' }),
    });
    const payments = { 'GET /v1/invoice_payments': { body: { data: [{ invoice: 'in_late' }] } } };
    const byMetadata = await handleCoursePlanEvent(
      event('charge.refunded', { id: 'ch_6', refunded: true, payment_intent: 'pi_6' }),
      webhookDeps(
        unknown.rpc,
        fakeStripe({
          ...payments,
          'GET /v1/invoices/in_late': {
            body: { id: 'in_late', parent: { subscription_details: { subscription: 'sub_late' } } },
          },
          'GET /v1/subscriptions/sub_late': { body: { id: 'sub_late', metadata: meta } },
        }),
      ),
    );
    expect(byMetadata?.status).toBe(500);
    // Si la factura trae la marca del plan, no hace falta leer la suscripción
    const byInvoice = await handleCoursePlanEvent(
      event('charge.dispute.created', { id: 'dp_1', payment_intent: 'pi_7' }),
      webhookDeps(
        unknown.rpc,
        fakeStripe({
          ...payments,
          'GET /v1/invoices/in_late': {
            body: {
              id: 'in_late',
              parent: { subscription_details: { subscription: 'sub_late', metadata: meta } },
            },
          },
        }),
      ),
    );
    expect(byInvoice?.status).toBe(500);
    // Si no se puede leer la factura, tampoco se pierde el aviso
    const unreadable = await handleCoursePlanEvent(
      event('charge.refunded', { id: 'ch_8', refunded: true, payment_intent: 'pi_8' }),
      webhookDeps(unknown.rpc, fakeStripe(payments)),
    );
    expect(unreadable?.status).toBe(500);
  });

  it('si no se puede buscar la factura del cobro contesta 500', async () => {
    const { rpc } = fakeRpc({});
    const response = await handleCoursePlanEvent(
      event('charge.refunded', { id: 'ch_5', refunded: true, payment_intent: 'pi_5' }),
      webhookDeps(rpc, fakeStripe({})),
    );
    expect(response?.status).toBe(500);
  });

  it('el cobro fallido marca la renovación sin quitar nada', async () => {
    const { rpc, calls } = fakeRpc({
      course_subscription_payment_failed: okData({ status: 'past_due' }),
    });
    const response = await handleCoursePlanEvent(
      event('invoice.payment_failed', invoice()),
      webhookDeps(rpc),
    );
    expect(await response?.text()).toBe('past_due');
    expect(calls.map((call) => call.name)).toEqual(['course_subscription_payment_failed']);
  });

  it('la cancelación al final del periodo marca el estado, con el periodo de su renglón', async () => {
    const { rpc, calls } = fakeRpc({ course_subscription_sync: okData({ status: 'updated' }) });
    const sub = {
      id: 'sub_1',
      status: 'active',
      customer: 'cus_1',
      cancel_at_period_end: true,
      metadata: meta,
      items: { data: [{ current_period_start: NOW, current_period_end: NOW + 30 * 86400 }] },
    };
    await handleCoursePlanEvent(event('customer.subscription.updated', sub), webhookDeps(rpc));
    expect(calls[0]?.args).toMatchObject({
      p_ref: 'sub_1',
      p_status: 'active',
      p_cancel_at_period_end: true,
      p_period_end: new Date((NOW + 30 * 86400) * 1000).toISOString(),
      p_event_at: new Date(NOW * 1000).toISOString(),
    });
  });

  it('el fin llega como ended, venga como deleted o como estado final', async () => {
    const { rpc, calls } = fakeRpc({
      course_subscription_sync: okData({ status: 'ended', revoked: 2 }),
    });
    const sub = { id: 'sub_1', status: 'canceled', metadata: meta, items: { data: [] } };
    await handleCoursePlanEvent(
      event('customer.subscription.deleted', { ...sub, status: 'active' }),
      webhookDeps(rpc),
    );
    await handleCoursePlanEvent(
      event('customer.subscription.updated', sub, NOW + 1),
      webhookDeps(rpc),
    );
    expect(calls.map((call) => call.args.p_status)).toEqual(['ended', 'ended']);
  });

  it('mapea los estados de Stripe', () => {
    expect(planStatusOf('trialing')).toBe('active');
    expect(planStatusOf('active')).toBe('active');
    expect(planStatusOf('past_due')).toBe('past_due');
    expect(planStatusOf('unpaid')).toBe('past_due');
    expect(planStatusOf('incomplete')).toBe('incomplete');
    expect(planStatusOf('canceled')).toBe('ended');
    expect(planStatusOf('incomplete_expired')).toBe('ended');
    expect(planStatusOf('otro')).toBeNull();
  });

  it('deja pasar lo que no es de un plan, sin tocar la base', async () => {
    const { rpc, calls } = fakeRpc({});
    const enarm = {
      id: 'sub_9',
      status: 'active',
      metadata: { mode: 'subscription', plan: 'monthly', user_id: USER },
    };
    expect(
      await handleCoursePlanEvent(event('customer.subscription.updated', enarm), webhookDeps(rpc)),
    ).toBeNull();
    expect(
      await handleCoursePlanEvent(
        event('checkout.session.completed', {
          id: 'cs_9',
          metadata: { mode: 'course', order_id: 'o' },
        }),
        webhookDeps(rpc),
      ),
    ).toBeNull();
    expect(
      await handleCoursePlanEvent(event('charge.refunded', { id: 'ch_1' }), webhookDeps(rpc)),
    ).toBeNull();
    expect(
      await handleCoursePlanEvent(
        event('invoice.paid', { id: 'in_9', lines: { data: [] } }),
        webhookDeps(rpc),
      ),
    ).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('un fallo de la base contesta 500 y un dato sin forma contesta 200', async () => {
    const failing = fakeRpc({ course_subscription_paid: dbError });
    const retry = await handleCoursePlanEvent(
      event('invoice.paid', invoice()),
      webhookDeps(failing.rpc),
    );
    expect(retry?.status).toBe(500);
    const invalid = fakeRpc({ course_subscription_paid: badData });
    const ignored = await handleCoursePlanEvent(
      event('invoice.paid', invoice()),
      webhookDeps(invalid.rpc),
    );
    expect(ignored?.status).toBe(200);
    const lookup = fakeRpc({ course_subscription_exists: dbError });
    const bare = invoice({ parent: { subscription_details: { subscription: 'sub_x' } } });
    expect(
      (await handleCoursePlanEvent(event('invoice.paid', bare), webhookDeps(lookup.rpc)))?.status,
    ).toBe(500);
  });

  it('una factura sin periodo no da acceso y lo deja en el registro', async () => {
    const { rpc, calls } = fakeRpc({});
    const context = webhookDeps(rpc);
    const response = await handleCoursePlanEvent(
      event('invoice.paid', invoice({ lines: { data: [] } })),
      context,
    );
    expect(response?.status).toBe(200);
    expect(calls).toHaveLength(0);
    expect(context.lines.join(' ')).toContain('sub_1');
  });
});

describe('openCoursePlanPortal', () => {
  const user = { id: USER, email: null };
  const portal = (
    rpc: PlanCheckoutDeps['rpc'],
    env: FunctionEnv = ENV,
    stripe = fakeStripe({
      'POST /v1/billing_portal/sessions': { body: { url: 'https://billing.stripe.com/p/x' } },
    }),
  ) => ({
    stripe,
    run: () =>
      openCoursePlanPortal(
        user,
        {
          env,
          fetch: stripe.fetch,
          log: () => undefined,
          checkoutContext: () =>
            Promise.resolve({ customerId: null } as unknown as CheckoutContext),
          rpc,
        },
        {},
      ),
  });

  it('abre el portal con su propia configuración y el cliente de la base', async () => {
    const { rpc } = fakeRpc({
      course_subscription_of_user: okData({ plan: 'pro', status: 'active', customer_id: 'cus_1' }),
    });
    const { stripe, run } = portal(rpc);
    const response = await run();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: 'https://billing.stripe.com/p/x' });
    const body = stripe.calls[0]?.body ?? '';
    expect(body).toContain('customer=cus_1');
    expect(body).toContain('configuration=bpc_plan');
  });

  it('sin configuración propia o sin suscripción no abre nada', async () => {
    const has = fakeRpc({
      course_subscription_of_user: okData({ plan: 'pro', status: 'active', customer_id: 'cus_1' }),
    });
    const noConfig = portal(has.rpc, { ...ENV, STRIPE_PORTAL_CONFIG_COURSE_PLAN: ' ' });
    expect((await noConfig.run()).status).toBe(503);
    expect(noConfig.stripe.calls).toHaveLength(0);
    const none = fakeRpc({ course_subscription_of_user: okData(null) });
    const missing = portal(none.rpc);
    expect((await missing.run()).status).toBe(404);
    expect(missing.stripe.calls).toHaveLength(0);
  });
});
