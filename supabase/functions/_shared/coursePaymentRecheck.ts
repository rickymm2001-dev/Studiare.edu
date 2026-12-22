// Volver a consultar el pago de una compra del carrito que se quedó pendiente o que ya se cerró (migración
// 20270122000003_course_payment_recheck.sql). Un manejador sin Deno, probado con Vitest
//   handleCoursePaymentRecheck  course-payment-recheck. El administrador da la compra, la función le pregunta a la
//                               pasarela y, si ya está pagada, la liquida por el mismo camino que el aviso
//
// El problema que resuelve. Solo el aviso de la pasarela liquida una compra. Si el aviso de Stripe o de Mercado Pago se
// pierde, el alumno pagó y la compra sigue pendiente, o quedó cerrada sin que nadie sepa del pago
//
// Reglas que se cumplen aquí
//   - Solo un administrador. Quién llama sale de su token, y la base lo revisa con ese mismo token
//     (admin_begin_payment_recheck pide course_admin_gate), igual que course-refund. Esa llamada deja el renglón de la
//     bitácora ANTES de hablar con la pasarela, así ninguna consulta se queda sin rastro
//   - La compra se lee de la base con la llave de servicio (course_payment_recheck_target). El navegador solo manda su id
//   - Aquí no hay otro camino para dar acceso. Stripe pasa por settleCartSession (courseCart.ts) y Mercado Pago por
//     applyMercadoPagoCartOrder (courseCartMercadoPago.ts), las mismas funciones del aviso, con el monto y la moneda
//     que dice la pasarela. Si el monto no cuadra, la base lo detiene igual que en el aviso
//   - El id de aviso es propio (recheck, y la compra o la order con su estado), así no choca con el de la pasarela. Si el
//     aviso de verdad llega después, la base contesta ya pagada y no duplica acceso, comisión, créditos ni correo
//   - Una compra que la base ya tiene pagada o devuelta se contesta sin hablar con la pasarela. Por una vencida, fallida
//     o cancelada sí se pregunta. Si se pagó, la base no da el acceso, deja el incidente paid_after_close y se contesta
//     needs_review. Si no se pagó, sigue cerrada y se contesta closed
//   - La respuesta nunca lleva datos del pagador ni de la tarjeta. Solo el estado y, si sigue pendiente, su vencimiento.
//     Lo que se guarda del aviso tampoco. El registro lleva ids y estados, nunca llaves, correos ni nombres
//   - Sin la llave de la pasarela de esa compra, o sin su migración aplicada, contesta not_configured. Si la pasarela no
//     contesta, provider
import { isUuid, type AuthenticatedUser, type FunctionEnv } from './billingTypes.ts';
import { settleCartSession } from './courseCart.ts';
import {
  applyMercadoPagoCartOrder,
  cartCheckoutOfOrder,
  ORDER_ID,
} from './courseCartMercadoPago.ts';
import { callRpc, readSessionObject, type CourseRpc } from './courseCheckout.ts';
import { asRecord, asString, corsHeaders, json, readJsonRecord, type Json } from './http.ts';
import { errorKind, getFromMercadoPago, isoOf } from './mercadopago.ts';
import { idOf } from './stripe.ts';
import type { RpcResult } from './video.ts';

export interface CoursePaymentRecheckDeps {
  env: FunctionEnv;
  fetch: typeof fetch;
  now: () => number;
  log: (line: string) => void;
  /** Quién es el dueño del token. null si Supabase no lo reconoce */
  authenticate: (authorization: string | null) => Promise<AuthenticatedUser | null>;
  /** Llama a una función de la base con el token del admin, para que auth.uid() sea esa persona */
  rpc: (authorization: string, name: string, args: Json) => Promise<RpcResult>;
  /** Funciones de la base con la llave de servicio. La lectura de la compra y las mismas del aviso */
  serviceRpc: CourseRpc;
}

/**
 * Lo que resultó de la consulta. paid si la compra quedó pagada ahora, already_paid si ya lo estaba, still_pending si
 * la pasarela todavía no tiene el pago, closed si la compra ya no admite pago y no tiene ninguno, amount_mismatch si se
 * pagó otro monto, needs_review si el pago existe y la base lo dejó como incidente, no_reference si la compra no tiene
 * una sesión o una order que se pueda consultar y not_found si no existe
 */
export type PaymentRecheckStatus =
  | 'paid'
  | 'already_paid'
  | 'still_pending'
  | 'closed'
  | 'amount_mismatch'
  | 'needs_review'
  | 'no_reference'
  | 'not_found';

export type PaymentRecheckError =
  'invalid' | 'unauthorized' | 'forbidden' | 'not_configured' | 'provider' | 'database';

const ERROR_STATUS: Record<PaymentRecheckError, number> = {
  invalid: 400,
  unauthorized: 401,
  forbidden: 403,
  database: 500,
  provider: 502,
  not_configured: 503,
};

/** Los estados de una compra que se cerró sin pago. Su sesión o su order pudo pagarse sin que llegara el aviso */
const CLOSED_UNPAID = new Set(['expired', 'failed', 'canceled']);

/** El prefijo de los ids de aviso de esta consulta. El aviso de la pasarela nunca empieza así */
export const RECHECK_EVENT_PREFIX = 'recheck:';

interface Target {
  status: string;
  provider: string | null;
  sessionId: string | null;
  expiresAt: string | null;
}

type Outcome = { status: PaymentRecheckStatus; expiresAt?: string | null } | PaymentRecheckError;

const ERRORS = new Set<string>(Object.keys(ERROR_STATUS));
const isError = (outcome: Outcome): outcome is PaymentRecheckError =>
  typeof outcome === 'string' && ERRORS.has(outcome);

/** La compra como la tiene la base. null si no existe, y lanza si la base falla */
async function readTarget(
  deps: CoursePaymentRecheckDeps,
  checkoutId: string,
): Promise<Target | null> {
  const read = await callRpc({ rpc: deps.serviceRpc }, 'course_payment_recheck_target', {
    p_checkout: checkoutId,
  });
  if (!read.ok) {
    deps.log(`course_payment_recheck_target falló ${String(read.status)} ${read.code}`);
    throw new Error('course_payment_recheck_target');
  }
  if (read.data === null || read.data === undefined) return null;
  const row = asRecord(read.data);
  const status = asString(row.status);
  if (!status) throw new Error('course_payment_recheck_target');
  return {
    status,
    provider: asString(row.provider),
    sessionId: asString(row.session_id),
    expiresAt: isoOf(row.expires_at),
  };
}

/** Lo que se contesta de una compra por el estado que tiene en la base */
function outcomeOfTarget(target: Target | null): Outcome {
  if (!target) return { status: 'not_found' };
  if (target.status === 'paid') return { status: 'already_paid' };
  if (target.status === 'pending') return { status: 'still_pending', expiresAt: target.expiresAt };
  return { status: 'closed' };
}

/** La compra otra vez, después de aplicar algo. Si esa lectura falla se contesta lo que ya se sabía */
async function currentOutcome(
  deps: CoursePaymentRecheckDeps,
  checkoutId: string,
  fallback: Outcome,
): Promise<Outcome> {
  try {
    return outcomeOfTarget(await readTarget(deps, checkoutId));
  } catch {
    return fallback;
  }
}

/** Lo que se contesta según lo que dijo settle_course_checkout */
async function outcomeOfSettle(
  deps: CoursePaymentRecheckDeps,
  checkoutId: string,
  result: string,
): Promise<Outcome> {
  switch (result) {
    case 'paid':
      return { status: 'paid' };
    case 'already_paid':
      return { status: 'already_paid' };
    case 'amount_mismatch':
      return { status: 'amount_mismatch' };
    case 'Sin compra':
      return { status: 'not_found' };
    case 'duplicate': {
      // Esta misma consulta ya se había aplicado. Si la compra está pagada, ya lo estaba. Si no, la vez anterior
      // terminó en un incidente y repetirla no lo cambia
      const now = await currentOutcome(deps, checkoutId, { status: 'needs_review' });
      return !isError(now) && now.status === 'already_paid' ? now : { status: 'needs_review' };
    }
    default:
      // closed (se pagó una compra ya cerrada) e intent_conflict (el cobro es de otra compra) quedan como incidente
      return { status: 'needs_review' };
  }
}

/** Lo que se guarda del aviso de esta consulta. Sin el pagador, su correo ni su dirección, que la sesión sí trae */
function sessionPayload(session: Json): Json {
  return {
    source: 'admin_recheck',
    object: 'checkout.session',
    id: asString(session.id),
    status: asString(session.status),
    payment_status: asString(session.payment_status),
    payment_intent: idOf(session.payment_intent),
    amount_total: session.amount_total ?? null,
    currency: asString(session.currency),
  };
}

async function recheckStripe(
  deps: CoursePaymentRecheckDeps,
  checkoutId: string,
  target: Target,
  sessionId: string,
): Promise<Outcome> {
  const key = deps.env.STRIPE_SECRET_KEY ?? '';
  if (key === '') return 'not_configured';
  let session: Json | null;
  try {
    session = await readSessionObject({ key, fetch: deps.fetch }, sessionId);
  } catch {
    session = null;
  }
  if (!session) {
    deps.log(`Stripe no devolvió la sesión de la compra ${checkoutId}`);
    return 'provider';
  }
  const metadata = asRecord(session.metadata);
  if (
    asString(session.id) !== sessionId ||
    metadata.mode !== 'course_cart' ||
    metadata.checkout_id !== checkoutId
  ) {
    deps.log(`La sesión que devolvió Stripe no es la de la compra ${checkoutId}`);
    return 'provider';
  }
  const status = asString(session.status);
  if (status === 'complete' && session.payment_status === 'paid') {
    const result = await settleCartSession({ log: deps.log, rpc: deps.serviceRpc }, session, {
      checkoutId,
      // La sesión no trae la hora del cobro. Se usa la de la consulta, como hace el aviso cuando el suyo no la trae
      paidAt: new Date(deps.now()).toISOString(),
      eventId: `${RECHECK_EVENT_PREFIX}${checkoutId}:paid`,
      payload: sessionPayload(session),
    });
    return outcomeOfSettle(deps, checkoutId, result);
  }
  if (status === 'expired') {
    // Lo mismo que hace el aviso checkout.session.expired. Solo cierra si la sesión sigue siendo la de la compra
    const closed = await callRpc({ rpc: deps.serviceRpc }, 'close_cart_for_session', {
      p_checkout: checkoutId,
      p_session: sessionId,
      p_status: 'expired',
    });
    if (!closed.ok) {
      if (closed.code === '22023') return { status: 'not_found' };
      deps.log(`close_cart_for_session falló ${String(closed.status)} ${closed.code}`);
      return 'database';
    }
    return currentOutcome(deps, checkoutId, { status: 'closed' });
  }
  // Abierta, o completa con la ficha de OXXO o la transferencia todavía sin pagar. La compra queda como estaba
  return outcomeOfTarget(target);
}

async function recheckMercadoPago(
  deps: CoursePaymentRecheckDeps,
  checkoutId: string,
  target: Target,
  orderId: string,
): Promise<Outcome> {
  const token = deps.env.MERCADOPAGO_ACCESS_TOKEN ?? '';
  if (token === '') return 'not_configured';
  // Una compra de la cuenta anterior guarda una preferencia, que no se puede leer como order
  if (!ORDER_ID.test(orderId)) return { status: 'no_reference' };
  let order: Json;
  try {
    order = await getFromMercadoPago(`/v1/orders/${orderId}`, token, deps.fetch);
  } catch (error) {
    deps.log(`Mercado Pago no devolvió la order de la compra ${checkoutId} (${errorKind(error)})`);
    return 'provider';
  }
  if (asString(order.id) !== orderId || cartCheckoutOfOrder(order) !== checkoutId) {
    deps.log(`La order que devolvió Mercado Pago no es la de la compra ${checkoutId}`);
    return 'provider';
  }
  const applied = await applyMercadoPagoCartOrder(
    order,
    { now: deps.now, log: deps.log, rpc: deps.serviceRpc },
    RECHECK_EVENT_PREFIX,
  );
  if (applied.step === 'failed') return 'database';
  if (applied.step === 'ignored') return 'provider';
  if (applied.line === 'Sin compra') return { status: 'not_found' };
  if (applied.step === 'settle') return outcomeOfSettle(deps, checkoutId, applied.line);
  // Lo demás no liquida. La compra queda como estaba, pendiente (con su vencimiento, que una ficha puede haber alargado)
  // o cerrada, o la pasarela la dio por cancelada, vencida o devuelta y quedó cerrada
  const closes = applied.step === 'close' || applied.step === 'reverse';
  return currentOutcome(deps, checkoutId, closes ? { status: 'closed' } : outcomeOfTarget(target));
}

export async function handleCoursePaymentRecheck(
  request: Request,
  deps: CoursePaymentRecheckDeps,
): Promise<Response> {
  const cors = corsHeaders(deps.env, request.headers.get('origin'));
  const reply = (body: unknown, status: number) =>
    json(body, status, { ...cors, 'cache-control': 'no-store' });
  const fail = (error: PaymentRecheckError) => reply({ error }, ERROR_STATUS[error]);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);
  const authorization = request.headers.get('authorization');
  const user = await deps.authenticate(authorization);
  if (!user || !authorization) return fail('unauthorized');

  const body = await readJsonRecord(request);
  const checkoutId = body.checkoutId;
  if (!isUuid(checkoutId)) return fail('invalid');

  // 1. La base revisa que quien llama es administrador y deja el renglón de la bitácora
  let begun: RpcResult;
  try {
    begun = await deps.rpc(authorization, 'admin_begin_payment_recheck', {
      p_checkout: checkoutId,
    });
  } catch {
    begun = { ok: false, status: 0, code: 'network' };
  }
  if (!begun.ok) {
    if (begun.code === '28000' || begun.status === 401) return fail('unauthorized');
    if (begun.code === '42501') return fail('forbidden');
    // La función se publicó antes de aplicar su migración. La base todavía no conoce admin_begin_payment_recheck
    if (begun.code === 'PGRST202' || begun.status === 404) return fail('not_configured');
    deps.log(`admin_begin_payment_recheck falló ${String(begun.status)} ${begun.code}`);
    return fail('database');
  }
  if (begun.data !== true) return reply({ status: 'not_found' }, 200);

  let outcome: Outcome;
  try {
    // 2. La compra como la tiene la base
    const target = await readTarget(deps, checkoutId);
    if (!target || (target.status !== 'pending' && !CLOSED_UNPAID.has(target.status))) {
      outcome = outcomeOfTarget(target);
    } else if (!target.sessionId) {
      // Nunca abrió su página de pago, así que no hay nada que preguntarle a la pasarela
      outcome = target.status === 'pending' ? { status: 'no_reference' } : outcomeOfTarget(target);
    } else if (target.provider === 'stripe') {
      // 3. Lo que dice la pasarela, por el mismo camino que su aviso
      outcome = await recheckStripe(deps, checkoutId, target, target.sessionId);
    } else if (target.provider === 'mercadopago') {
      outcome = await recheckMercadoPago(deps, checkoutId, target, target.sessionId);
    } else {
      deps.log(`La compra ${checkoutId} tiene una pasarela que esta función no conoce`);
      outcome = 'provider';
    }
  } catch {
    deps.log(`La consulta del pago de la compra ${checkoutId} no se pudo aplicar`);
    outcome = 'database';
  }
  if (isError(outcome)) return fail(outcome);
  deps.log(`Consulta del pago de la compra ${checkoutId} por ${user.id}, ${outcome.status}`);
  return reply(
    outcome.status === 'still_pending'
      ? { status: outcome.status, expiresAt: outcome.expiresAt ?? null }
      : { status: outcome.status },
    200,
  );
}
