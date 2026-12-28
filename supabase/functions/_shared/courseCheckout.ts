// Compra de clases, bloques y materias con un solo pago (B1 del plan de pregrado, docs/STRIPE.md sección Compra
// de clases). Dos manejadores y ninguno sabe de Deno, así se prueban con Vitest (D-096)
//   handleCreateCourseCheckout  create-course-checkout. Abre la orden en la base y la sesión de Stripe
//   handleCourseEvent           los avisos de Stripe que son de una orden de curso. payment-webhook-stripe los
//                               desvía aquí antes de su camino de suscripciones y pases, que no cambia
//
// Reglas que se cumplen aquí
//   - Quién compra sale del token, nunca del cuerpo. El precio sale de la base, nunca del navegador. El navegador
//     solo dice qué producto y con qué forma de pago
//   - Nunca se cierra una orden por un reloj propio. Una orden pendiente solo se cierra por lo que dice Stripe de
//     su sesión (expirada, o el aviso de pago fallido), o al reemplazarla porque el alumno cambió de forma de pago
//     y Stripe confirmó que expiró la sesión anterior
//   - Una sesión terminada pero sin pagar (la ficha de OXXO o la CLABE de SPEI ya salieron) no se cierra ni se
//     reemplaza. El alumno todavía puede pagarla
//   - El acceso lo da la base (settle_course_order) con el monto y la moneda que cobró Stripe, comparados con la
//     orden. Un aviso repetido, tardío o fuera de orden no duplica nada
//   - Un fallo de la base o de Stripe contesta 500 para que Stripe reintente. Un estado final (orden inexistente,
//     reembolsada, cerrada) contesta 200 para que no insista
//   - El registro lleva ids y estados, nunca correos, nombres ni llaves
import {
  isUuid,
  type AuthenticatedUser,
  type CheckoutContext,
  type FunctionEnv,
} from './billingTypes.ts';
import {
  asNumber,
  asRecord,
  asString,
  corsHeaders,
  json,
  readJsonRecord,
  text,
  type Json,
} from './http.ts';
import { handleInstructionsEvent } from './courseInstructions.ts';
import { noteSessionWallet } from './paymentWallet.ts';
import {
  createStripeCustomer,
  idOf,
  isMissingCustomer,
  oxxoExpiresAt,
  storedEvent,
  stripeCall,
  stripeFailureLine,
  unixToIso,
  type StripeClient,
} from './stripe.ts';

export type CourseMethod = 'card' | 'oxxo' | 'spei';
export const isCourseMethod = (value: unknown): value is CourseMethod =>
  value === 'card' || value === 'oxxo' || value === 'spei';

/**
 * Cuánto dura abierta la sesión de una compra con tarjeta. Stripe pide entre 30 minutos y 24 horas. Se usa el
 * mínimo con un minuto de margen, para que una orden pendiente de alguien que se arrepintió no estorbe mucho
 */
export const COURSE_CARD_SESSION_MINUTES = 31;

/** La ruta de la app a la que regresa Stripe. Debe ser la de commerceLaneText.paths.purchaseResult */
export const COURSE_RESULT_PATH = '/compra/resultado';

/** Respuesta de una función de la base con la llave de servicio. Nunca lanza, devuelve el código si falla */
export type CourseRpcResult =
  { ok: true; data: unknown } | { ok: false; status: number; code: string };
export type CourseRpc = (name: string, args: Json) => Promise<CourseRpcResult>;

/** La orden de un curso con su regreso a la app. estado distingue el regreso de una sesión cancelada */
export function courseResultUrl(appUrl: string, orderId: string, state?: 'cancelado'): string {
  const target = new URL(appUrl);
  target.pathname = `${target.pathname.replace(/\/+$/, '')}${COURSE_RESULT_PATH}`;
  target.searchParams.set('orden', orderId);
  if (state) target.searchParams.set('estado', state);
  return target.toString();
}

// ---------------------------------------------------------------------------------------------
// La sesión de pago

export interface CourseSessionInput {
  appUrl: string;
  userId: string;
  customerId: string;
  orderId: string;
  productId: string;
  method: CourseMethod;
  /** El título del producto, como lo ve el alumno en la página de pago */
  title: string;
  /** Lo que cobra la orden, en centavos. Sale de la base */
  amountCents: number;
  oxxoExpiresDays: number;
  nowMs: number;
}

export const PAYMENT_METHOD_TYPE = {
  card: 'card',
  oxxo: 'oxxo',
  spei: 'customer_balance',
} as const;

/** El aviso junto al botón de pagar. Sin cifras, que salen de la orden */
export function courseNoticeText(method: CourseMethod): string {
  const base = 'Es un pago único. No se renueva ni guarda tu tarjeta.';
  if (method === 'card') return `${base} Tu acceso se activa al confirmarse el pago.`;
  if (method === 'oxxo') {
    return `${base} Paga la ficha en OXXO antes de que venza. Tu acceso se activa cuando llega el pago, y te llega la ficha por correo.`;
  }
  return `${base} Transfiere el monto exacto a la CLABE que te da Stripe. Tu acceso se activa cuando llega la transferencia.`;
}

/**
 * La sesión de una compra de curso. mode payment, una línea con price_data en pesos (el monto es el de la
 * orden), solo el método elegido, sin códigos de promoción (cambiarían el monto y la comprobación del aviso
 * lo rechazaría) y sin impuesto automático, porque el precio ya incluye el IVA. La orden, el alumno y el
 * producto van en la metadata de la sesión y del cobro, para encontrar la orden en cualquier aviso. SPEI es
 * customer_balance con transferencia de México, como el pase, y necesita el cliente
 */
export function courseSessionParams(input: CourseSessionInput): URLSearchParams {
  const params = new URLSearchParams({
    mode: 'payment',
    customer: input.customerId,
    'line_items[0][price_data][currency]': 'mxn',
    'line_items[0][price_data][unit_amount]': String(input.amountCents),
    'line_items[0][price_data][product_data][name]': input.title.slice(0, 250),
    'line_items[0][quantity]': '1',
    'allowed_payment_method_types[0]': PAYMENT_METHOD_TYPE[input.method],
    client_reference_id: input.userId,
    'metadata[order_id]': input.orderId,
    'metadata[user_id]': input.userId,
    'metadata[product_id]': input.productId,
    'metadata[mode]': 'course',
    'metadata[method]': input.method,
    'payment_intent_data[metadata][order_id]': input.orderId,
    'payment_intent_data[metadata][user_id]': input.userId,
    'payment_intent_data[metadata][product_id]': input.productId,
    'payment_intent_data[metadata][mode]': 'course',
    'payment_intent_data[metadata][method]': input.method,
    locale: 'es-419',
    'custom_text[submit][message]': courseNoticeText(input.method),
    success_url: courseResultUrl(input.appUrl, input.orderId),
    cancel_url: courseResultUrl(input.appUrl, input.orderId, 'cancelado'),
  });
  if (input.method === 'card') {
    params.set(
      'expires_at',
      String(Math.floor(input.nowMs / 1000) + COURSE_CARD_SESSION_MINUTES * 60),
    );
  } else if (input.method === 'oxxo') {
    params.set('payment_method_options[oxxo][expires_after_days]', String(input.oxxoExpiresDays));
    // Para calcular el vencimiento de la ficha al llegar el aviso
    params.set('metadata[oxxo_days]', String(input.oxxoExpiresDays));
  } else {
    params.set('payment_method_options[customer_balance][funding_type]', 'bank_transfer');
    params.set('payment_method_options[customer_balance][bank_transfer][type]', 'mx_bank_transfer');
  }
  return params;
}

// ---------------------------------------------------------------------------------------------
// Crear el pago

export interface CourseCheckoutDeps {
  env: FunctionEnv;
  fetch: typeof fetch;
  now: () => number;
  /** Deja constancia de por qué algo falló, sin llaves ni datos del alumno */
  log: (line: string) => void;
  /** Quién es el usuario del token que llegó. null si no es válido */
  authenticate: (authorization: string | null) => Promise<AuthenticatedUser | null>;
  /** Lo que la base sabe del alumno (checkout_context). De aquí salen su cliente de Stripe y los días de OXXO */
  checkoutContext: (userId: string) => Promise<CheckoutContext>;
  linkCustomer: (link: { userId: string; customerId: string }) => Promise<void>;
  /** Funciones de la base con la llave de servicio */
  rpc: CourseRpc;
}

/**
 * Si se puede abrir la página de Stripe (tarjeta, OXXO o SPEI) para un curso. Cerrada por omisión, porque los cursos se
 * cobran con Mercado Pago y, de Stripe, solo con los botones de Apple Pay y Google Pay del carrito
 */
export const courseStripeHosted = (env: Pick<FunctionEnv, 'COURSE_STRIPE_HOSTED'>): boolean =>
  env.COURSE_STRIPE_HOSTED === 'true';

type CourseCheckoutError =
  | 'invalid'
  | 'unauthorized'
  | 'unavailable'
  | 'no_price'
  | 'already_owned'
  | 'pending_overlap'
  | 'provider'
  | 'not_configured';

const ERROR_STATUS: Record<CourseCheckoutError, number> = {
  invalid: 400,
  unauthorized: 401,
  unavailable: 404,
  no_price: 409,
  already_owned: 409,
  pending_overlap: 409,
  provider: 502,
  not_configured: 503,
};

interface OpenedOrder {
  orderId: string;
  method: CourseMethod;
  title: string;
  amountCents: number;
  sessionId: string | null;
}

type OpenResult =
  | { ok: true; order: OpenedOrder }
  | {
      ok: false;
      reason: 'unavailable' | 'no_price' | 'already_owned' | 'pending_overlap' | 'provider';
    };

/** Llama a la base sin lanzar nunca */
export async function callRpc(
  deps: { rpc: CourseRpc },
  name: string,
  args: Json,
): Promise<CourseRpcResult> {
  try {
    return await deps.rpc(name, args);
  } catch {
    return { ok: false, status: 0, code: 'network' };
  }
}

function parseOpened(data: unknown): OpenResult {
  const row = asRecord(data);
  if (row.ok !== true) {
    const reason = row.reason;
    return reason === 'unavailable' ||
      reason === 'no_price' ||
      reason === 'already_owned' ||
      reason === 'pending_overlap'
      ? { ok: false, reason }
      : { ok: false, reason: 'provider' };
  }
  const amount = asNumber(row.amount_cents);
  const orderId = asString(row.order_id);
  const title = asString(row.title);
  if (!isUuid(orderId) || !isCourseMethod(row.method) || amount === null || amount <= 0 || !title) {
    return { ok: false, reason: 'provider' };
  }
  return {
    ok: true,
    order: {
      orderId,
      method: row.method,
      title,
      amountCents: Math.round(amount),
      sessionId: asString(row.checkout_session_id),
    },
  };
}

/**
 * La sesión de Checkout como la devuelve Stripe, con su monto, su moneda y su metadata. null si no se pudo leer. La usan
 * readSession y la consulta del admin de un pago que se quedó pendiente (coursePaymentRecheck.ts)
 */
export async function readSessionObject(
  client: StripeClient,
  sessionId: string,
): Promise<Json | null> {
  const reply = await stripeCall(
    client,
    'GET',
    `/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
  );
  if (!reply.ok || !asString(reply.body.status)) return null;
  return reply.body;
}

/** Lo que dice Stripe de una sesión. null si no se pudo leer */
export async function readSession(
  client: StripeClient,
  sessionId: string,
): Promise<{
  status: string;
  url: string | null;
  paymentStatus: string | null;
  paymentIntent: string | null;
  /** hosted o elements (los botones de Apple Pay y Google Pay del carrito) */
  uiMode: string | null;
  /** Solo de una sesión elements. Es del navegador que la pidió y no se guarda */
  clientSecret: string | null;
} | null> {
  const session = await readSessionObject(client, sessionId);
  const status = asString(session?.status);
  if (!session || !status) return null;
  return {
    status,
    url: asString(session.url),
    paymentStatus: asString(session.payment_status),
    paymentIntent: idOf(session.payment_intent),
    uiMode: asString(session.ui_mode),
    clientSecret: asString(session.client_secret),
  };
}

/** Cancela el cobro de una transferencia que no llegó. true solo si Stripe contesta canceled */
export async function cancelIntent(client: StripeClient, intentId: string): Promise<boolean> {
  try {
    const reply = await stripeCall(
      client,
      'POST',
      `/v1/payment_intents/${encodeURIComponent(intentId)}/cancel`,
    );
    if (reply.ok && asString(reply.body.status) === 'canceled') return true;
    // Si un intento anterior ya lo canceló y murió antes de cerrar la orden, Stripe rechaza cancelarlo otra
    // vez. Se lee el cobro, y canceled en esa lectura vale igual. Sin esto el producto quedaría bloqueado
    const read = await stripeCall(
      client,
      'GET',
      `/v1/payment_intents/${encodeURIComponent(intentId)}`,
    );
    return read.ok && asString(read.body.status) === 'canceled';
  } catch {
    return false;
  }
}

/** Pide a Stripe que venza una sesión abierta. true solo si Stripe lo confirma */
export async function expireSession(client: StripeClient, sessionId: string): Promise<boolean> {
  const reply = await stripeCall(
    client,
    'POST',
    `/v1/checkout/sessions/${encodeURIComponent(sessionId)}/expire`,
  );
  return reply.ok && asString(reply.body.status) === 'expired';
}

/** Crea la compra de un curso y devuelve dónde pagar. Con el token de quien compra, nunca con datos del cuerpo */
export async function handleCreateCourseCheckout(
  request: Request,
  deps: CourseCheckoutDeps,
): Promise<Response> {
  const cors = corsHeaders(deps.env, request.headers.get('origin'));
  const reply = (body: unknown, status: number) =>
    json(body, status, { ...cors, 'cache-control': 'no-store' });
  const fail = (error: CourseCheckoutError) => reply({ error }, ERROR_STATUS[error]);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);
  const user = await deps.authenticate(request.headers.get('authorization'));
  if (!user) return fail('unauthorized');

  const body = await readJsonRecord(request);
  const productId = body.productId;
  const method = body.method;
  if (!isUuid(productId) || !isCourseMethod(method)) return fail('invalid');
  const appUrl = deps.env.APP_URL ?? '';
  const key = deps.env.STRIPE_SECRET_KEY ?? '';
  if (appUrl === '' || key === '' || !courseStripeHosted(deps.env)) return fail('not_configured');
  const client: StripeClient = { key, fetch: deps.fetch };

  try {
    // Hasta tres vueltas. Una sesión que se reemplaza o dos toques seguidos del mismo botón
    for (let turn = 0; turn < 3; turn += 1) {
      const opened = await callRpc(deps, 'open_course_order', {
        p_user: user.id,
        p_product: productId,
        p_method: method,
      });
      if (!opened.ok) {
        deps.log(`open_course_order falló ${String(opened.status)} ${opened.code}`);
        return fail('provider');
      }
      const result = parseOpened(opened.data);
      if (!result.ok) return fail(result.reason);
      const order = result.order;

      if (order.sessionId === null) {
        const created = await createSession(order, user, productId, client, deps);
        if (created === 'retry') continue;
        return typeof created === 'string' ? fail(created) : reply(created, 200);
      }

      // La orden ya tiene sesión. Lo que Stripe dice de ella decide, nunca un reloj nuestro
      const session = await readSession(client, order.sessionId);
      if (!session) {
        deps.log(`No se pudo leer la sesión de la orden ${order.orderId}`);
        return fail('provider');
      }
      if (session.status === 'complete') {
        // Una transferencia SPEI puede no vencer nunca y bloquear el producto. Si el alumno pide otra forma de
        // pago, se cancela el cobro en Stripe y solo si Stripe contesta canceled se cierra la orden y se abre otra
        if (
          order.method === 'spei' &&
          method !== 'spei' &&
          session.paymentStatus !== 'paid' &&
          session.paymentIntent
        ) {
          if (await cancelIntent(client, session.paymentIntent)) {
            const closed = await callRpc(deps, 'close_pending_order', {
              p_order: order.orderId,
              p_status: 'canceled',
            });
            if (closed.ok && closed.data === true) continue;
          } else {
            deps.log(`Stripe no canceló el cobro SPEI de la orden ${order.orderId}`);
          }
        }
        // La ficha de OXXO o la CLABE de SPEI ya salieron, o el pago está por llegar. No se cierra
        return reply(
          { status: 'pending_payment', orderId: order.orderId, method: order.method },
          200,
        );
      }
      if (session.status === 'open') {
        if (order.method === method && session.url) {
          return reply({ status: 'open', orderId: order.orderId, url: session.url }, 200);
        }
        // Otra forma de pago. Solo si Stripe confirma que la sesión expiró se cierra la orden y se abre otra
        if (!(await expireSession(client, order.sessionId))) {
          deps.log(`Stripe no expiró la sesión de la orden ${order.orderId}`);
          return fail('provider');
        }
        const closed = await callRpc(deps, 'close_pending_order', {
          p_order: order.orderId,
          p_status: 'canceled',
        });
        if (!closed.ok) return fail('provider');
        if (closed.data !== true) {
          return reply(
            { status: 'pending_payment', orderId: order.orderId, method: order.method },
            200,
          );
        }
        continue;
      }
      if (session.status === 'expired') {
        const closed = await callRpc(deps, 'close_pending_order', {
          p_order: order.orderId,
          p_status: 'expired',
        });
        if (!closed.ok) return fail('provider');
        if (closed.data !== true) {
          return reply(
            { status: 'pending_payment', orderId: order.orderId, method: order.method },
            200,
          );
        }
        continue;
      }
      deps.log(`La sesión de la orden ${order.orderId} tiene un estado desconocido`);
      return fail('provider');
    }
    return fail('provider');
  } catch (error) {
    // Sin red hacia Stripe o una respuesta ilegible. Solo el tipo de error, sin llaves ni datos del alumno
    const kind = error instanceof Error ? error.name : typeof error;
    deps.log(`No se pudo crear la compra de curso. ${kind}`);
    return fail('provider');
  }
}

/**
 * Crea la sesión de Stripe de una orden que no tiene. Si Stripe falla la orden se queda pendiente sin sesión y
 * el siguiente intento la reutiliza. Devuelve el cuerpo de la respuesta, el error, o retry si la orden ya no
 * aceptó la sesión (otro toque la ligó antes) y hay que volver a leerla
 */
async function createSession(
  order: OpenedOrder,
  user: AuthenticatedUser,
  productId: string,
  client: StripeClient,
  deps: CourseCheckoutDeps,
): Promise<Json | CourseCheckoutError | 'retry'> {
  let context: CheckoutContext;
  try {
    context = await deps.checkoutContext(user.id);
  } catch {
    deps.log('No se pudo leer checkout_context antes de abrir la compra de un curso');
    return 'provider';
  }
  const known = context.customerId;
  let customerId = known ?? (await createStripeCustomer(client, user, deps, null));
  if (!customerId) return 'provider';
  const paramsFor = (customer: string) =>
    courseSessionParams({
      appUrl: deps.env.APP_URL ?? '',
      userId: user.id,
      customerId: customer,
      orderId: order.orderId,
      productId,
      method: order.method,
      title: order.title,
      amountCents: order.amountCents,
      oxxoExpiresDays: context.oxxoExpiresDays,
      nowMs: deps.now(),
    });
  let created = await stripeCall(client, 'POST', '/v1/checkout/sessions', paramsFor(customerId));
  // El cliente guardado puede ya no existir (se borró en Stripe o se cambió de llaves). Se crea otro y se
  // reintenta una vez, como en suscripciones y pases
  if (!created.ok && known && isMissingCustomer(created)) {
    customerId = await createStripeCustomer(client, user, deps, known);
    if (!customerId) return 'provider';
    created = await stripeCall(client, 'POST', '/v1/checkout/sessions', paramsFor(customerId));
  }
  if (!created.ok) {
    deps.log(
      `Stripe rechazó la compra de la orden ${order.orderId}. ${stripeFailureLine(created)}`,
    );
    return 'provider';
  }
  const sessionId = asString(created.body.id);
  const url = asString(created.body.url);
  if (!sessionId || !url) {
    deps.log(`Stripe creó la sesión de la orden ${order.orderId} sin id o sin dirección`);
    return 'provider';
  }
  const attached = await callRpc(deps, 'attach_checkout_session', {
    p_order: order.orderId,
    p_session: sessionId,
    p_expires_at: unixToIso(created.body.expires_at),
  });
  if (!attached.ok || attached.data !== true) {
    // La sesión nueva no quedó ligada. Se vence en Stripe para que nadie pague una orden que no la conoce
    const expired = await expireSession(client, sessionId).catch(() => false);
    deps.log(
      `No se pudo ligar la sesión a la orden ${order.orderId}. ${expired ? 'La sesión se venció' : 'No se pudo vencer'}`,
    );
    return attached.ok ? 'retry' : 'provider';
  }
  return { status: 'open', orderId: order.orderId, url };
}

// ---------------------------------------------------------------------------------------------
// Avisos de Stripe

export interface CourseWebhookDeps {
  env: FunctionEnv;
  fetch: typeof fetch;
  now: () => number;
  log: (line: string) => void;
  rpc: CourseRpc;
}

/** Un fallo de la base que Stripe debe reintentar. La llama un aviso y la atrapa handleCourseEvent */
class RetryLater extends Error {}

/** Llama a la base. Un fallo final (la orden no existe) devuelve null. Cualquier otro lanza para que Stripe reintente */
async function applyRpc(
  deps: CourseWebhookDeps,
  name: string,
  args: Json,
): Promise<{ data: unknown } | null> {
  const result = await callRpc(deps, name, args);
  if (result.ok) return { data: result.data };
  if (result.code === '22023') {
    deps.log(`${name} dijo que la orden no existe`);
    return null;
  }
  deps.log(`${name} falló ${String(result.status)} ${result.code}`);
  throw new RetryLater(name);
}

const done = (line: string) => text(line, 200);

/** La orden de un cobro, por el cobro guardado en la base o, si el aviso llegó antes que el pago, por su metadata */
async function orderOfCharge(
  charge: Json,
  deps: CourseWebhookDeps,
): Promise<{ orderId: string; amountCents: number | null } | null> {
  const intent = idOf(charge.payment_intent);
  if (intent) {
    const lookup = await applyRpc(deps, 'course_order_of_intent', { p_intent: intent });
    const row = asRecord(lookup?.data);
    if (isUuid(row.order_id))
      return { orderId: row.order_id, amountCents: asNumber(row.amount_cents) };
  }
  const metadata = asRecord(charge.metadata);
  if (metadata.mode === 'course' && isUuid(metadata.order_id)) {
    return { orderId: metadata.order_id, amountCents: null };
  }
  return null;
}

/**
 * Un aviso de Stripe. null si no es de una orden de curso, y entonces sigue su camino de siempre. Si es de
 * un curso devuelve la respuesta para Stripe, 200 o 500
 */
export async function handleCourseEvent(
  event: Json,
  deps: CourseWebhookDeps,
): Promise<Response | null> {
  const eventId = asString(event.id);
  const type = asString(event.type);
  const object = asRecord(asRecord(event.data).object);
  if (!eventId || !type) return null;
  try {
    switch (type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
      case 'checkout.session.async_payment_failed':
      case 'checkout.session.expired':
        return await sessionEvent(event, eventId, type, object, deps);
      case 'payment_intent.requires_action':
        // La ficha de OXXO o las instrucciones de SPEI. Solo se guarda su enlace (courseInstructions.ts)
        return await handleInstructionsEvent(event, deps);
      case 'charge.refunded':
        return await refundEvent(event, eventId, object, deps);
      case 'refund.updated':
      case 'refund.failed':
      case 'charge.refund.updated':
        return await refundFailedEvent(object, deps);
      case 'charge.dispute.created':
        return await disputeCreated(object, deps);
      case 'charge.dispute.closed':
        return await disputeClosed(event, eventId, object, deps);
      default:
        return null;
    }
  } catch (error) {
    if (error instanceof RetryLater) return text('No se pudo aplicar', 500);
    deps.log('Un aviso de curso falló sin una causa conocida');
    return text('No se pudo aplicar', 500);
  }
}

async function sessionEvent(
  event: Json,
  eventId: string,
  type: string,
  object: Json,
  deps: CourseWebhookDeps,
): Promise<Response | null> {
  const metadata = asRecord(object.metadata);
  if (metadata.mode !== 'course') return null;
  const sessionId = asString(object.id);
  const orderId = metadata.order_id;
  if (!isUuid(orderId) || !sessionId) {
    deps.log(`Aviso de curso sin orden válida en ${type}`);
    return done('Ignorado');
  }

  if (type === 'checkout.session.async_payment_failed' || type === 'checkout.session.expired') {
    const closed = await applyRpc(deps, 'close_course_order_for_session', {
      p_order: orderId,
      p_session: sessionId,
      p_status: type === 'checkout.session.expired' ? 'expired' : 'failed',
    });
    return done(closed?.data === true ? 'Cerrada' : 'Sin cambios');
  }

  const paid =
    type === 'checkout.session.async_payment_succeeded' || object.payment_status === 'paid';
  if (paid) {
    const settled = await applyRpc(deps, 'settle_course_order', {
      p_order: orderId,
      p_paid_at: unixToIso(event.created) ?? new Date(deps.now()).toISOString(),
      p_payment_intent: idOf(object.payment_intent),
      p_amount_cents: asNumber(object.amount_total),
      p_currency: asString(object.currency),
      p_event_id: eventId,
      p_payload: storedEvent(event),
    });
    const status = asString(asRecord(settled?.data).status) ?? 'Sin orden';
    if (status === 'amount_mismatch' || status === 'closed' || status === 'intent_conflict') {
      deps.log(`El pago de la orden ${orderId} quedó como incidente ${status}. Revísalo en Stripe`);
    }
    // Con Apple Pay o Google Pay, Mis compras lo dice en lugar de Tarjeta. Es un extra que nunca lanza
    if (status === 'paid' || status === 'already_paid') await noteSessionWallet(deps, object);
    return done(status);
  }

  // checkout.session.completed sin pagar. La ficha de OXXO o los datos de SPEI ya salieron. No da acceso
  const created = asNumber(object.created);
  const days = Number(metadata.oxxo_days);
  const expiresAt =
    metadata.method === 'oxxo' && created !== null
      ? oxxoExpiresAt(created * 1000, Number.isInteger(days) && days > 0 ? days : 3)
      : null;
  await applyRpc(deps, 'attach_checkout_session', {
    p_order: orderId,
    p_session: sessionId,
    p_expires_at: expiresAt,
  });
  // M3. El correo de la ficha o de SPEI. Es de cortesía: si la base lo rechaza o no contesta no se reintenta el
  // aviso de Stripe, porque lo importante (ligar la sesión) ya quedó. La base lo encola una sola vez por orden
  const mailed = await callRpc(deps, 'enqueue_course_pending_email', { p_order: orderId });
  if (!mailed.ok && mailed.code !== '22023') {
    deps.log(`El correo de pago pendiente de la orden ${orderId} no se encoló`);
  }
  return done('Pendiente');
}

/**
 * La comisión de un cobro cuya orden ya no existe (se borró la cuenta del comprador y con ella la orden). La base la
 * halla por el cobro guardado en el renglón de comisión y la reversa. Sin comisión de ese cobro no hace nada
 */
async function reverseCommissionOfIntent(
  deps: CourseWebhookDeps,
  intent: string | null,
  reason: 'refund' | 'chargeback',
): Promise<void> {
  if (!intent) return;
  await applyRpc(deps, 'commission_reverse_by_intent', { p_intent: intent, p_reason: reason });
}

async function refundEvent(
  event: Json,
  eventId: string,
  charge: Json,
  deps: CourseWebhookDeps,
): Promise<Response | null> {
  const found = await orderOfCharge(charge, deps);
  if (!found) {
    // Sin orden. Si la cuenta del comprador se borró, su comisión sigue en el libro y el reembolso la debe reversar
    if (charge.refunded === true) {
      await reverseCommissionOfIntent(deps, idOf(charge.payment_intent), 'refund');
    }
    return null;
  }
  if (charge.refunded === true) {
    const reversed = await applyRpc(deps, 'reverse_course_order', {
      p_order: found.orderId,
      p_reason: 'refund',
      p_event_id: eventId,
      p_payload: storedEvent(event),
      p_payment_intent: idOf(charge.payment_intent),
    });
    if (!reversed) await reverseCommissionOfIntent(deps, idOf(charge.payment_intent), 'refund');
    return done(asString(asRecord(reversed?.data).status) ?? 'Sin orden');
  }
  // Un reembolso parcial no quita el acceso. Queda para que una persona lo revise
  await applyRpc(deps, 'record_order_incident', {
    p_order: found.orderId,
    p_kind: 'partial_refund',
    p_detail: {
      event_id: eventId,
      refunded_cents: asNumber(charge.amount_refunded),
      amount_cents: asNumber(charge.amount),
    },
  });
  deps.log(
    `Reembolso parcial de la orden ${found.orderId}. No cambia el acceso. Revísalo en Stripe`,
  );
  return done('Parcial');
}

/**
 * Un reembolso que Stripe no completó (refund.updated o refund.failed con status failed o canceled). La solicitud
 * en refunding de esa orden vuelve a approved con un intento más y el admin recibe un aviso (B2). Un reembolso que
 * no es de un curso, o que sigue pendiente o salió bien, sigue su camino. Si sale bien, el aviso charge.refunded
 * es el que quita el acceso
 */
async function refundFailedEvent(refund: Json, deps: CourseWebhookDeps): Promise<Response | null> {
  const status = asString(refund.status);
  if (status !== 'failed' && status !== 'canceled') return null;
  const refundId = asString(refund.id);
  const intent = idOf(refund.payment_intent);
  if (!refundId || !intent) return null;
  const lookup = await applyRpc(deps, 'course_order_of_intent', { p_intent: intent });
  const row = asRecord(lookup?.data);
  if (!isUuid(row.order_id)) return null;
  const reset = await applyRpc(deps, 'record_course_refund_failure', {
    p_order: row.order_id,
    p_refund: refundId,
    p_status: status,
    p_reason: asString(refund.failure_reason),
  });
  deps.log(`Reembolso ${refundId} de la orden ${row.order_id} quedó en ${status}`);
  return done(asString(asRecord(reset?.data).status) ?? 'Ignorado');
}

async function disputeCreated(dispute: Json, deps: CourseWebhookDeps): Promise<Response | null> {
  const intent = idOf(dispute.payment_intent);
  if (!intent) return null;
  const lookup = await applyRpc(deps, 'course_order_of_intent', { p_intent: intent });
  const row = asRecord(lookup?.data);
  if (!isUuid(row.order_id)) return null;
  // Abrir un contracargo no cambia el acceso. La base marca la orden en disputa y deja un aviso al admin para
  // que alguien responda la disputa en Stripe (B2)
  await applyRpc(deps, 'record_course_dispute', {
    p_order: row.order_id,
    p_dispute: asString(dispute.id) ?? 'desconocida',
    p_kind: 'opened',
    p_payment_intent: intent,
    // El estado decide si la orden se marca en disputa. Una consulta (warning_needs_response) no la marca
    p_detail: { reason: asString(dispute.reason), status: asString(dispute.status) },
  });
  deps.log(
    `Contracargo abierto ${asString(dispute.id) ?? '?'} de la orden ${row.order_id}. No cambia el acceso hasta que Stripe lo cierre`,
  );
  return done('Registrado');
}

async function disputeClosed(
  event: Json,
  eventId: string,
  dispute: Json,
  deps: CourseWebhookDeps,
): Promise<Response | null> {
  // Solo uno perdido por el total quita el acceso. Uno ganado, uno cerrado sin perder (warning_closed, prevented) y
  // uno perdido por menos del cobro regresan la orden a pagada si había quedado en disputa (B2). Los demás cierres
  // (por ejemplo charge_refunded) no cambian nada: de ese ya se encarga el aviso del reembolso
  const status = asString(dispute.status);
  if (
    status !== 'lost' &&
    status !== 'won' &&
    status !== 'warning_closed' &&
    status !== 'prevented'
  ) {
    return null;
  }
  const intent = idOf(dispute.payment_intent);
  if (!intent) return null;
  let found: { orderId: string; amountCents: number | null } | null = null;
  const lookup = await applyRpc(deps, 'course_order_of_intent', { p_intent: intent });
  const row = asRecord(lookup?.data);
  if (isUuid(row.order_id))
    found = { orderId: row.order_id, amountCents: asNumber(row.amount_cents) };
  if (!found) {
    // El cobro todavía no está en la base. Su metadata dice si es de un curso
    const key = deps.env.STRIPE_SECRET_KEY ?? '';
    if (key === '') return null;
    const reply = await stripeCall(
      { key, fetch: deps.fetch },
      'GET',
      `/v1/payment_intents/${encodeURIComponent(intent)}`,
    );
    if (!reply.ok) {
      deps.log(`No se pudo leer el cobro del contracargo. ${stripeFailureLine(reply)}`);
      throw new RetryLater('lectura del cobro');
    }
    const metadata = asRecord(reply.body.metadata);
    if (metadata.mode !== 'course' || !isUuid(metadata.order_id)) return null;
    found = { orderId: metadata.order_id, amountCents: asNumber(reply.body.amount_received) };
  }
  const disputeId = asString(dispute.id) ?? 'desconocida';
  if (status !== 'lost') {
    await applyRpc(deps, 'record_course_dispute', {
      p_order: found.orderId,
      p_dispute: disputeId,
      p_kind: status === 'won' ? 'won' : 'closed',
      p_payment_intent: intent,
      p_detail: { status },
    });
    return done(status === 'won' ? 'Ganado' : 'Cerrado');
  }
  const amount = asNumber(dispute.amount);
  if (found.amountCents !== null && amount !== null && amount < found.amountCents) {
    // Uno parcial no quita el acceso, igual que un reembolso parcial. La orden sale de la disputa (regresa a
    // pagada con las mismas guardas que una ganada) y el admin recibe un aviso, porque el banco se llevó dinero
    await applyRpc(deps, 'record_course_dispute', {
      p_order: found.orderId,
      p_dispute: disputeId,
      p_kind: 'partial_lost',
      p_payment_intent: intent,
      p_detail: { status, amount },
    });
    await applyRpc(deps, 'record_order_incident', {
      p_order: found.orderId,
      p_kind: 'partial_chargeback',
      p_detail: { event_id: eventId, disputed_cents: amount, amount_cents: found.amountCents },
    });
    deps.log(
      `Contracargo parcial perdido de la orden ${found.orderId}. No cambia el acceso. Revísalo en Stripe`,
    );
    return done('Parcial');
  }
  // La bitácora de disputas. Quitar el acceso lo hace solo reverse_course_order
  await applyRpc(deps, 'record_course_dispute', {
    p_order: found.orderId,
    p_dispute: disputeId,
    p_kind: 'lost',
    p_payment_intent: intent,
    p_detail: { amount },
  });
  const reversed = await applyRpc(deps, 'reverse_course_order', {
    p_order: found.orderId,
    p_reason: 'chargeback',
    p_event_id: eventId,
    p_payload: storedEvent(event),
    p_payment_intent: intent,
  });
  if (!reversed) await reverseCommissionOfIntent(deps, intent, 'chargeback');
  return done(asString(asRecord(reversed?.data).status) ?? 'Sin orden');
}
