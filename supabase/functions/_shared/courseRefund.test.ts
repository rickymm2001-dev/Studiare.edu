import { describe, expect, it } from 'vitest';
import type { Json } from './http.ts';
import {
  handleCourseRefund,
  isAlreadyRefunded,
  isRefundUnsupported,
  isRetryable,
  type CourseRefundDeps,
} from './courseRefund.ts';
import type { RpcResult } from './video.ts';

const APP = 'https://app.ejemplo.mx';
const REQUEST = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const ORDER = '4a9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e60';
const PI = 'pi_3Abc123def456';

const okData = (data: unknown): RpcResult => ({ ok: true, data });

/** Un Stripe simulado que respeta la llave de idempotencia. Cuenta los reembolsos que de verdad crea */
function fakeStripe(
  options: {
    failWith?: { status: number; error: Json } | null;
    refundStatus?: string;
    alreadyRefunded?: boolean;
    network?: boolean;
  } = {},
) {
  const created = new Map<string, Json>();
  const requests: { path: string; key: string | null; body: URLSearchParams }[] = [];
  const fetchImpl = ((input: string | URL | Request, init?: RequestInit) => {
    const path = (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).replace('https://api.stripe.com', '');
    const headers = new Headers(init?.headers);
    const key = headers.get('idempotency-key');
    const body = new URLSearchParams(init?.body instanceof URLSearchParams || typeof init?.body === 'string' ? init.body : '');
    requests.push({ path, key, body });
    if (options.network) return Promise.reject(new Error('sin red'));
    const respond = (status: number, payload: Json) =>
      Promise.resolve(new Response(JSON.stringify(payload), { status }));
    if (options.failWith) return respond(options.failWith.status, { error: options.failWith.error });
    if (options.alreadyRefunded) {
      return respond(400, { error: { type: 'invalid_request_error', code: 'charge_already_refunded' } });
    }
    if (key && created.has(key)) return respond(200, created.get(key) ?? {});
    const refund = { id: `re_${String(created.size + 1).padStart(6, '0')}abc`, status: options.refundStatus ?? 'succeeded' };
    if (key) created.set(key, refund);
    return respond(200, refund);
  }) as typeof fetch;
  return { fetch: fetchImpl, requests, refunds: () => created.size };
}

interface RpcCall {
  authorization: string;
  name: string;
  args: Json;
}

function harness(
  options: {
    begin?: RpcResult;
    record?: RpcResult;
    stripe?: ReturnType<typeof fakeStripe>;
    key?: string | undefined;
  } = {},
) {
  const calls: RpcCall[] = [];
  const logs: string[] = [];
  const stripe = options.stripe ?? fakeStripe();
  const deps: CourseRefundDeps = {
    env: { APP_URL: APP, ...(options.key === undefined && 'key' in options ? {} : { STRIPE_SECRET_KEY: options.key ?? 'sk_test_falsa' }) },
    fetch: stripe.fetch,
    now: () => 0,
    log: (line) => logs.push(line),
    authenticate: (authorization) =>
      Promise.resolve(
        authorization === 'Bearer admin' ? { id: 'admin-1', email: null } : null,
      ),
    rpc: (authorization, name, args) => {
      calls.push({ authorization, name, args });
      if (name === 'admin_begin_course_refund') {
        return Promise.resolve(
          options.begin ??
            okData({
              ok: true,
              kind: 'request',
              request_id: REQUEST,
              order_id: ORDER,
              payment_intent: PI,
              method: 'card',
              amount_cents: 12000,
              idempotency_key: `course-refund-${ORDER}-1`,
            }),
        );
      }
      return Promise.resolve(options.record ?? okData({ ok: true }));
    },
  };
  return { deps, calls, logs, stripe };
}

const post = (body: unknown, token: string | null = 'Bearer admin') =>
  new Request('https://proyecto.supabase.co/functions/v1/course-refund', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: APP,
      ...(token === null ? {} : { authorization: token }),
    },
    body: JSON.stringify(body),
  });

const read = async (response: Response) => (await response.json()) as Json;

describe('course-refund', () => {
  it('reembolsa el cobro completo con la llave de la orden y registra el resultado', async () => {
    const h = harness();
    const response = await handleCourseRefund(post({ requestId: REQUEST }), h.deps);
    expect(response.status).toBe(200);
    expect(await read(response)).toEqual({ status: 'submitted' });
    expect(h.stripe.requests).toHaveLength(1);
    const sent = h.stripe.requests[0];
    expect(sent?.path).toBe('/v1/refunds');
    expect(sent?.key).toBe(`course-refund-${ORDER}-1`);
    expect(sent?.body.get('payment_intent')).toBe(PI);
    // Reembolso total únicamente. Nunca se manda un monto
    expect(sent?.body.has('amount')).toBe(false);
    expect(h.calls.map((c) => c.name)).toEqual(['admin_begin_course_refund', 'admin_record_course_refund']);
    expect(h.calls.every((c) => c.authorization === 'Bearer admin')).toBe(true);
    expect(h.calls[1]?.args).toMatchObject({
      p_request: REQUEST,
      p_incident: null,
      p_outcome: 'submitted',
      p_refund_id: 're_000001abc',
    });
  });

  it('una orden de un carrito devuelve solo su monto y dice de qué compra es', async () => {
    const checkout = '5b9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e61';
    const h = harness({
      begin: okData({
        ok: true,
        kind: 'request',
        request_id: REQUEST,
        order_id: ORDER,
        payment_intent: PI,
        method: 'card',
        amount_cents: 27000,
        checkout_id: checkout,
        partial: true,
        idempotency_key: `course-refund-${ORDER}-1`,
      }),
    });
    const response = await handleCourseRefund(post({ requestId: REQUEST }), h.deps);
    expect(response.status).toBe(200);
    const sent = h.stripe.requests[0];
    expect(sent?.body.get('payment_intent')).toBe(PI);
    expect(sent?.body.get('amount')).toBe('27000');
    expect(sent?.body.get('metadata[order_id]')).toBe(ORDER);
    expect(sent?.body.get('metadata[checkout_id]')).toBe(checkout);
    expect(sent?.body.get('metadata[mode]')).toBe('course_cart');
  });

  it('una orden de un carrito sin monto válido no pide nada a Stripe', async () => {
    for (const bad of [
      { amount_cents: 0, checkout_id: '5b9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e61' },
      { amount_cents: 27000, checkout_id: null },
      { amount_cents: 270.5, checkout_id: '5b9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e61' },
    ]) {
      const h = harness({
        begin: okData({
          ok: true,
          kind: 'request',
          request_id: REQUEST,
          order_id: ORDER,
          payment_intent: PI,
          method: 'card',
          partial: true,
          idempotency_key: `course-refund-${ORDER}-1`,
          ...bad,
        }),
      });
      const response = await handleCourseRefund(post({ requestId: REQUEST }), h.deps);
      expect(response.status).toBe(502);
      expect(h.stripe.requests).toHaveLength(0);
      expect(h.calls.map((c) => c.name)).toEqual(['admin_begin_course_refund']);
    }
  });

  it('un reintento con la misma llave no crea un segundo reembolso', async () => {
    const stripe = fakeStripe();
    const first = harness({ stripe });
    const second = harness({ stripe });
    await handleCourseRefund(post({ requestId: REQUEST }), first.deps);
    const again = await handleCourseRefund(post({ requestId: REQUEST }), second.deps);
    expect(again.status).toBe(200);
    expect(stripe.requests).toHaveLength(2);
    expect(stripe.refunds()).toBe(1);
    // Los dos registros traen el mismo reembolso
    expect(second.calls[1]?.args.p_refund_id).toBe(first.calls[1]?.args.p_refund_id);
  });

  it('un cobro que Stripe ya tenía devuelto se registra como ya devuelto, sin otro reembolso', async () => {
    const h = harness({ stripe: fakeStripe({ alreadyRefunded: true }) });
    const response = await handleCourseRefund(post({ requestId: REQUEST }), h.deps);
    expect(response.status).toBe(200);
    expect(await read(response)).toEqual({ status: 'already_refunded' });
    expect(h.calls[1]?.args).toMatchObject({ p_outcome: 'already_refunded', p_refund_id: null });
  });

  it('un fallo de Stripe se registra como failed y contesta 502 sin llaves en el registro', async () => {
    const h = harness({
      stripe: fakeStripe({ failWith: { status: 402, error: { type: 'api_error', code: 'processing_error', message: 'x sk_test_secreta' } } }),
    });
    const response = await handleCourseRefund(post({ requestId: REQUEST }), h.deps);
    expect(response.status).toBe(502);
    expect(h.calls[1]?.args).toMatchObject({ p_outcome: 'failed' });
    expect(JSON.stringify(h.calls[1]?.args)).not.toContain('sk_test');
    expect(h.logs.join(' ')).not.toContain('sk_test');
  });

  it.each([
    [409, { type: 'idempotency_error', code: 'idempotency_key_in_use' }],
    [429, { type: 'rate_limit_error', code: 'rate_limit' }],
    [500, { type: 'api_error', code: 'internal' }],
    [503, { type: 'api_error', code: 'unavailable' }],
  ])('un %s de Stripe no se registra como fallido y se reintenta con la misma llave', async (status, error) => {
    const h = harness({ stripe: fakeStripe({ failWith: { status, error } }) });
    const response = await handleCourseRefund(post({ requestId: REQUEST }), h.deps);
    expect(response.status).toBe(502);
    expect(h.calls.map((c) => c.name)).toEqual(['admin_begin_course_refund']);
    expect(h.stripe.requests[0]?.key).toBe(`course-refund-${ORDER}-1`);
  });

  it('un reembolso que Stripe marca como failed no cuenta como hecho', async () => {
    const h = harness({ stripe: fakeStripe({ refundStatus: 'failed' }) });
    const response = await handleCourseRefund(post({ requestId: REQUEST }), h.deps);
    expect(response.status).toBe(502);
    expect(h.calls[1]?.args.p_outcome).toBe('failed');
  });

  it('sin red no se registra nada, para reintentar con la misma llave', async () => {
    const h = harness({ stripe: fakeStripe({ network: true }) });
    const response = await handleCourseRefund(post({ requestId: REQUEST }), h.deps);
    expect(response.status).toBe(502);
    expect(h.calls.map((c) => c.name)).toEqual(['admin_begin_course_refund']);
  });

  it('un pago de OXXO se desvía a transferencia y nunca llama a Stripe', async () => {
    const h = harness({ begin: okData({ ok: false, reason: 'transfer' }) });
    const response = await handleCourseRefund(post({ requestId: REQUEST }), h.deps);
    expect(response.status).toBe(200);
    expect(await read(response)).toEqual({ status: 'transfer' });
    expect(h.stripe.requests).toHaveLength(0);
    expect(h.calls.map((c) => c.name)).toEqual(['admin_begin_course_refund']);
  });

  it('si Stripe dice que ese pago no se reembolsa, la solicitud pasa a transferencia', async () => {
    const h = harness({
      stripe: fakeStripe({
        failWith: { status: 400, error: { type: 'invalid_request_error', code: 'refund_not_supported', message: 'no' } },
      }),
    });
    const response = await handleCourseRefund(post({ requestId: REQUEST }), h.deps);
    expect(response.status).toBe(200);
    expect(await read(response)).toEqual({ status: 'transfer' });
    expect(h.calls[1]?.args.p_outcome).toBe('unsupported');
  });

  it('un incidente se reembolsa con su propia llave y no toca la solicitud', async () => {
    const h = harness({
      begin: okData({
        ok: true,
        kind: 'incident',
        incident_id: 7,
        order_id: ORDER,
        payment_intent: PI,
        idempotency_key: 'course-incident-refund-7-1',
      }),
    });
    const response = await handleCourseRefund(post({ incidentId: 7 }), h.deps);
    expect(response.status).toBe(200);
    expect(h.stripe.requests[0]?.key).toBe('course-incident-refund-7-1');
    expect(h.calls[0]?.args).toEqual({ p_request: null, p_incident: 7 });
    expect(h.calls[1]?.args).toMatchObject({ p_request: null, p_incident: 7, p_outcome: 'submitted' });
  });

  it('quien no es admin recibe 403 y Stripe no se llama', async () => {
    const h = harness({ begin: { ok: false, status: 403, code: '42501' } });
    const response = await handleCourseRefund(post({ requestId: REQUEST }), h.deps);
    expect(response.status).toBe(403);
    expect(h.stripe.requests).toHaveLength(0);
  });

  it('sin sesión contesta 401 y no habla con la base', async () => {
    const h = harness();
    const none = await handleCourseRefund(post({ requestId: REQUEST }, null), h.deps);
    const bad = await handleCourseRefund(post({ requestId: REQUEST }, 'Bearer otro'), h.deps);
    expect([none.status, bad.status]).toEqual([401, 401]);
    expect(h.calls).toHaveLength(0);
  });

  it('una solicitud que no está aprobada contesta 409 con el motivo', async () => {
    const h = harness({ begin: okData({ ok: false, reason: 'not_approved' }) });
    const response = await handleCourseRefund(post({ requestId: REQUEST }), h.deps);
    expect(response.status).toBe(409);
    expect(await read(response)).toMatchObject({ error: 'conflict', reason: 'not_approved' });
    expect(h.stripe.requests).toHaveLength(0);
  });

  it('rechaza cuerpos inválidos y la falta de llave de Stripe', async () => {
    const h = harness();
    for (const body of [{}, { requestId: 'x' }, { requestId: REQUEST, incidentId: 1 }, { incidentId: -1 }]) {
      expect((await handleCourseRefund(post(body), h.deps)).status).toBe(400);
    }
    const noKey = harness({ key: '' });
    expect((await handleCourseRefund(post({ requestId: REQUEST }), noKey.deps)).status).toBe(503);
    expect(h.calls).toHaveLength(0);
    expect(noKey.calls).toHaveLength(0);
  });

  it('no usa una llave de idempotencia ni un cobro mal formados', async () => {
    const bad = harness({
      begin: okData({ ok: true, kind: 'request', order_id: ORDER, payment_intent: 'no-es-un-cobro', idempotency_key: 'x' }),
    });
    expect((await handleCourseRefund(post({ requestId: REQUEST }), bad.deps)).status).toBe(502);
    expect(bad.stripe.requests).toHaveLength(0);
  });

  it('solo contesta a POST y a OPTIONS', async () => {
    const h = harness();
    const get = await handleCourseRefund(new Request('https://x.mx/', { method: 'GET' }), h.deps);
    expect(get.status).toBe(405);
    const options = await handleCourseRefund(new Request('https://x.mx/', { method: 'OPTIONS', headers: { origin: APP } }), h.deps);
    expect(options.status).toBe(204);
  });
});

describe('clasificar a Stripe', () => {
  it('reconoce un cobro ya devuelto y un medio de pago sin reembolso', () => {
    expect(isAlreadyRefunded({ ok: false, body: { error: { code: 'charge_already_refunded' } } })).toBe(true);
    expect(isAlreadyRefunded({ ok: true, body: {} })).toBe(false);
    expect(isRefundUnsupported({ ok: false, body: { error: { message: 'This payment method does not support refunds.' } } })).toBe(true);
    expect(isRefundUnsupported({ ok: false, body: { error: { code: 'processing_error' } } })).toBe(false);
    expect(isRetryable({ ok: false, status: 409, body: {} })).toBe(true);
    expect(isRetryable({ ok: false, status: 402, body: { error: { type: 'card_error' } } })).toBe(false);
    expect(isRetryable({ ok: true, status: 200, body: {} })).toBe(false);
  });
});
