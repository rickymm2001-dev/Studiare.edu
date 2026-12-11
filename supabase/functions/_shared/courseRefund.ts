// Devolver el dinero de un curso (B2 del plan de pregrado, docs/STRIPE.md sección Devoluciones de cursos). Una
// sola función para el admin, course-refund. No sabe de Deno, así se prueba con Vitest y un Stripe simulado
//
// Qué hace. Toma una solicitud aprobada o un incidente de dinero fuera de lugar y pide a Stripe el reembolso TOTAL
// del cobro de la orden. Qué NO hace. No quita ningún acceso. El acceso lo quita solo el aviso charge.refunded del
// webhook, por reverse_course_order (B1), para que haya una sola vía de salida
//
// Reglas
//   - Quién pide sale del token y la base decide si es admin y si usa su dispositivo activo. Las funciones de la
//     base se llaman con ese mismo token, nunca con la llave de servicio. Esta función solo guarda la llave de Stripe
//   - Antes de hablar con Stripe, admin_begin_course_refund valida y marca la solicitud en curso. Un pago que
//     Stripe no reembolsa (OXXO) contesta transfer y NO se llama a Stripe: se devuelve a mano
//   - La llave de idempotencia la fija la base (orden e intento fallido). Un reintento después de un fallo de
//     red usa la misma, y Stripe contesta el mismo reembolso en lugar de crear otro. Si el cobro ya estaba
//     devuelto, Stripe lo rechaza y se toma como ya devuelto
//   - El registro lleva ids y estados, nunca correos, nombres ni llaves
import { isUuid, type AuthenticatedUser, type FunctionEnv } from './billingTypes.ts';
import {
  asNumber,
  asRecord,
  asString,
  corsHeaders,
  json,
  readJsonRecord,
  type Json,
} from './http.ts';
import { stripeCall, stripeFailureLine, type StripeClient } from './stripe.ts';
import type { RpcResult } from './video.ts';

export interface CourseRefundDeps {
  env: FunctionEnv;
  fetch: typeof fetch;
  now: () => number;
  log: (line: string) => void;
  /** Quién es el dueño del token. null si Supabase no lo reconoce */
  authenticate: (authorization: string | null) => Promise<AuthenticatedUser | null>;
  /** Llama a una función de la base con el token del admin, para que auth.uid() sea esa persona */
  rpc: (authorization: string, name: string, args: Json) => Promise<RpcResult>;
}

export type CourseRefundError =
  | 'invalid'
  | 'unauthorized'
  | 'forbidden'
  | 'conflict'
  | 'provider'
  | 'not_configured';

const ERROR_STATUS: Record<CourseRefundError, number> = {
  invalid: 400,
  unauthorized: 401,
  forbidden: 403,
  conflict: 409,
  provider: 502,
  not_configured: 503,
};

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{10,200}$/;
const PAYMENT_INTENT = /^pi_[A-Za-z0-9_]{5,200}$/;

/** Stripe contestó que ese cobro ya estaba devuelto por completo */
export function isAlreadyRefunded(reply: { ok: boolean; body: Json }): boolean {
  const failure = asRecord(reply.body.error);
  return !reply.ok && failure.code === 'charge_already_refunded';
}

/**
 * Stripe dice que ese medio de pago no se reembolsa por su API. POR VERIFICAR en modo prueba (docs/STRIPE.md). Se
 * reconoce por el código o por el texto, y solo manda la solicitud a transferencia, nunca devuelve dinero
 */
export function isRefundUnsupported(reply: { ok: boolean; body: Json }): boolean {
  const failure = asRecord(reply.body.error);
  const message = asString(failure.message) ?? '';
  return (
    !reply.ok &&
    (failure.code === 'refund_not_supported' ||
      failure.code === 'payment_method_not_refundable' ||
      /(does not|doesn't|cannot|can't|not) (support|be refunded|allow).{0,40}refund/i.test(message) ||
      /refunds? (are|is) not (supported|available)/i.test(message))
  );
}

/**
 * retry es un fallo que no dice nada del reembolso: choque de idempotencia (409), límite de velocidad (429) o un
 * error de Stripe (5xx). No se registra como fallido, porque Stripe pudo crear el reembolso o puede crearlo con la
 * misma llave. El admin reintenta y la misma llave devuelve el mismo reembolso
 */
type Outcome = 'submitted' | 'already_refunded' | 'failed' | 'unsupported' | 'retry';

/** Un fallo de Stripe que se reintenta con la misma llave y no se registra */
export function isRetryable(reply: { ok: boolean; status: number; body: Json }): boolean {
  const type = asString(asRecord(reply.body.error).type);
  return (
    !reply.ok &&
    (reply.status === 409 ||
      reply.status === 429 ||
      reply.status >= 500 ||
      type === 'idempotency_error' ||
      type === 'api_connection_error' ||
      type === 'rate_limit_error')
  );
}

/** Pide el reembolso total del cobro. Lanza solo si no hay red */
/** La parte de un carrito que se devuelve. Sale de admin_begin_course_refund con partial true */
interface CartPart {
  checkoutId: string;
  amountCents: number;
}

/** partial true pide checkout_id y un monto positivo. Si falta algo no se devuelve nada (undefined) */
function cartPartOf(start: Json): CartPart | null | undefined {
  if (start.partial !== true) return null;
  const checkoutId = asString(start.checkout_id);
  const amount = asNumber(start.amount_cents);
  if (!checkoutId || !isUuid(checkoutId) || amount === null || !Number.isInteger(amount) || amount <= 0) {
    return undefined;
  }
  return { checkoutId, amountCents: amount };
}

async function requestRefund(
  client: StripeClient,
  paymentIntent: string,
  orderId: string | null,
  kind: 'request' | 'incident',
  idempotencyKey: string,
  cart: CartPart | null = null,
): Promise<{ outcome: Outcome; refundId: string | null; detail: Json }> {
  const params = new URLSearchParams({
    payment_intent: paymentIntent,
    reason: 'requested_by_customer',
    'metadata[kind]': `course_${kind}`,
  });
  if (orderId) params.set('metadata[order_id]', orderId);
  if (cart) {
    // Una orden de un carrito comparte el cobro con las demás. Solo se devuelve lo que cobró esa orden, y la
    // metadata dice de qué compra es para que el aviso del reembolso revierta solo a esa hija
    params.set('amount', String(cart.amountCents));
    params.set('metadata[mode]', 'course_cart');
    params.set('metadata[checkout_id]', cart.checkoutId);
  }
  const reply = await stripeCall(client, 'POST', '/v1/refunds', params, { idempotencyKey });
  if (reply.ok) {
    const status = asString(reply.body.status);
    const refundId = asString(reply.body.id);
    // failed y canceled son un reembolso que no llegó. Los demás (pending, succeeded, requires_action) ya están en curso
    if (status === 'failed' || status === 'canceled' || !refundId) {
      return { outcome: 'failed', refundId: null, detail: { status: status ?? 'unknown' } };
    }
    return { outcome: 'submitted', refundId, detail: { status } };
  }
  const error = asRecord(reply.body.error);
  const detail: Json = {
    http: reply.status,
    type: asString(error.type) ?? 'unknown',
    code: asString(error.code) ?? 'unknown',
  };
  if (isRetryable(reply)) return { outcome: 'retry', refundId: null, detail };
  if (isAlreadyRefunded(reply)) return { outcome: 'already_refunded', refundId: null, detail };
  if (isRefundUnsupported(reply)) return { outcome: 'unsupported', refundId: null, detail };
  return { outcome: 'failed', refundId: null, detail };
}

/** Devuelve el dinero de una solicitud aprobada o de un incidente. Solo admin, con su token */
export async function handleCourseRefund(
  request: Request,
  deps: CourseRefundDeps,
): Promise<Response> {
  const cors = corsHeaders(deps.env, request.headers.get('origin'));
  const reply = (body: unknown, status: number) =>
    json(body, status, { ...cors, 'cache-control': 'no-store' });
  const fail = (error: CourseRefundError, extra: Json = {}) =>
    reply({ error, ...extra }, ERROR_STATUS[error]);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);
  const authorization = request.headers.get('authorization');
  const user = await deps.authenticate(authorization);
  if (!user || !authorization) return fail('unauthorized');

  const body = await readJsonRecord(request);
  const requestId = body.requestId;
  const incidentId = body.incidentId;
  const hasRequest = typeof requestId === 'string' && /^[0-9a-f-]{36}$/i.test(requestId);
  const hasIncident = typeof incidentId === 'number' && Number.isSafeInteger(incidentId) && incidentId > 0;
  if (hasRequest === hasIncident) return fail('invalid');
  const key = deps.env.STRIPE_SECRET_KEY ?? '';
  if (key === '') return fail('not_configured');
  const client: StripeClient = { key, fetch: deps.fetch };
  const target = {
    p_request: hasRequest ? requestId : null,
    p_incident: hasIncident ? incidentId : null,
  };

  // 1. La base valida, marca la solicitud en curso y dice qué cobro devolver
  const begun = await deps.rpc(authorization, 'admin_begin_course_refund', target);
  if (!begun.ok) {
    if (begun.code === '28000' || begun.status === 401) return fail('unauthorized');
    if (begun.code === '42501') return fail('forbidden');
    deps.log(`admin_begin_course_refund falló ${String(begun.status)} ${begun.code}`);
    return fail('provider');
  }
  const start = asRecord(begun.data);
  if (start.ok !== true) {
    const why = asString(start.reason) ?? 'conflict';
    // Un pago de OXXO no se reembolsa por Stripe. La base ya lo dejó por transferencia
    if (why === 'transfer') return reply({ status: 'transfer' }, 200);
    return fail('conflict', { reason: why });
  }
  const paymentIntent = asString(start.payment_intent);
  const idempotencyKey = asString(start.idempotency_key);
  const orderId = asString(start.order_id);
  if (
    !paymentIntent ||
    !PAYMENT_INTENT.test(paymentIntent) ||
    !idempotencyKey ||
    !IDEMPOTENCY_KEY.test(idempotencyKey)
  ) {
    deps.log('La base no mandó un cobro o una llave de idempotencia válidos');
    return fail('provider');
  }
  const kind = start.kind === 'incident' ? 'incident' : 'request';
  const cart = kind === 'request' ? cartPartOf(start) : null;
  if (cart === undefined) {
    // Sin el monto de la hija se devolvería el cobro entero del carrito. Mejor no pedir nada
    deps.log(`La base marcó la orden ${orderId ?? '?'} como parte de un carrito sin compra o sin monto válidos`);
    return fail('provider');
  }

  // 2. Stripe. Sin red no se sabe si recibió el pedido: no se registra nada y se reintenta con la misma llave
  let result: Awaited<ReturnType<typeof requestRefund>>;
  try {
    result = await requestRefund(client, paymentIntent, orderId, kind, idempotencyKey, cart);
  } catch (error) {
    deps.log(`No se pudo hablar con Stripe para devolver. ${error instanceof Error ? error.name : 'error'}`);
    return fail('provider');
  }

  // Un choque de idempotencia, un límite de velocidad o un error de Stripe no se registran como fallidos
  if (result.outcome === 'retry') {
    deps.log(`Stripe pidió reintentar la devolución de la orden ${orderId ?? '?'}. No se registró nada`);
    return fail('provider');
  }

  // 3. Lo que pasó queda en la base
  const recorded = await deps.rpc(authorization, 'admin_record_course_refund', {
    ...target,
    p_outcome: result.outcome,
    p_refund_id: result.refundId,
    p_detail: result.detail,
  });
  if (!recorded.ok) {
    deps.log(
      `admin_record_course_refund falló ${String(recorded.status)} ${recorded.code}. Resultado ${result.outcome}`,
    );
    return fail('provider');
  }
  if (result.outcome === 'failed') {
    deps.log(`Stripe no devolvió el cobro de la orden ${orderId ?? '?'}. ${stripeFailureLine({ ok: false, status: 0, body: { error: result.detail } })}`);
    return fail('provider');
  }
  if (result.outcome === 'unsupported') {
    return kind === 'request' ? reply({ status: 'transfer' }, 200) : fail('conflict', { reason: 'unsupported' });
  }
  return reply({ status: result.outcome }, 200);
}
