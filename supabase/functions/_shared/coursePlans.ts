// Suscripciones Plus, Pro y Premium de pregrado (B3, docs/SUSCRIPCIONES.md). Tres manejadores y ninguno sabe de Deno,
// así se prueban con Vitest (D-096)
//   handleCreatePlanCheckout  create-plan-checkout. Abre la sesión de Stripe en modo suscripción
//   handleCoursePlanEvent     los avisos de Stripe que son de una suscripción de plan. payment-webhook-stripe los desvía
//                             aquí antes de su camino del ENARM, que no cambia
//   openCoursePlanPortal      el portal de Stripe para administrar o cancelar. Lo llama create-portal-session cuando
//                             el cuerpo trae kind course_plan
//
// Reglas que se cumplen aquí
//   - Quién se suscribe sale del token, nunca del cuerpo. El precio sale de la base y el Price de Stripe es el que
//     guarda product_prices. El navegador solo dice qué plan y si es mensual o anual
//   - Antes de abrir la sesión se lee el Price en Stripe y se comprueba que está activo, que es recurrente del tipo
//     pedido, en pesos y por el mismo monto que dice la base. Si no cuadra no se abre nada
//   - Solo tarjeta, sin códigos de promoción y sin créditos, para que lo cobrado sea el precio de la base
//   - Una suscripción de plan se reconoce por metadata mode course_plan en la sesión y en la suscripción. Así el camino
//     del ENARM nunca ve estos avisos. Una factura sin metadata se reconoce porque su suscripción ya está en la base
//   - El acceso lo da el pago de la factura (invoice.paid), no el alta. Terminar lo hace customer.subscription.deleted
//     o un estado final, y la base ignora todo lo que llegue después de terminada
//   - Un fallo de la base contesta 500 para que Stripe reintente. Un dato sin forma contesta 200 con una línea en el
//     registro, porque reintentar no lo arregla
//   - El registro lleva ids y estados, nunca correos, nombres ni llaves
import {
  isUuid,
  type AuthenticatedUser,
  type CheckoutContext,
  type FunctionEnv,
} from './billingTypes.ts';
import type { CourseRpc, CourseRpcResult, CourseWebhookDeps } from './courseCheckout.ts';
import {
  asArray,
  asNumber,
  asRecord,
  asString,
  corsHeaders,
  json,
  readJsonRecord,
  text,
  type Json,
} from './http.ts';
import {
  createStripeCustomer,
  idOf,
  invoiceOfPayments,
  invoicePaymentParams,
  isMissingCustomer,
  storedEvent,
  stripeCall,
  stripeFailureLine,
  unixToIso,
  type StripeClient,
} from './stripe.ts';

export type PlanBilling = 'month' | 'year';
export const isPlanBilling = (value: unknown): value is PlanBilling =>
  value === 'month' || value === 'year';

/** La marca que llevan la sesión y la suscripción de un plan, para que el camino del ENARM no las toque */
export const COURSE_PLAN_MODE = 'course_plan';

/** La ruta de la app a la que regresa Stripe. Debe ser la de contentLaneText.paths.myCourses */
export const PLAN_RESULT_PATH = '/mis-cursos';

/** Una dirección de la app con su ruta y los parámetros que se pidan */
export function planResultUrl(appUrl: string, state: 'ok' | 'cancelado' | 'portal'): string {
  const target = new URL(appUrl);
  target.pathname = `${target.pathname.replace(/\/+$/, '')}${PLAN_RESULT_PATH}`;
  target.searchParams.set('suscripcion', state);
  return target.toString();
}

/** El aviso junto al botón de pagar. Sin cifras, que salen del Price */
export function planNoticeText(billing: PlanBilling): string {
  const every = billing === 'month' ? 'cada mes' : 'cada año';
  return `Se renueva solo ${every} con esta tarjeta hasta que lo canceles. Puedes cancelar cuando quieras desde Mis cursos y conservas el acceso hasta el final del periodo pagado.`;
}

// ---------------------------------------------------------------------------------------------
// La sesión de pago

export interface PlanSessionInput {
  appUrl: string;
  userId: string;
  customerId: string;
  productId: string;
  plan: string;
  billing: PlanBilling;
  stripePriceId: string;
  /** Cuándo vence la sesión, en segundos Unix. Stripe pide entre 30 minutos y 24 horas desde que se crea */
  expiresAt: number;
}

/**
 * La sesión de una suscripción de plan. mode subscription, una línea con el Price de la base, solo tarjeta, sin
 * códigos de promoción, sin prueba y sin impuesto automático (el precio ya incluye el IVA). Quién, qué producto y
 * qué plan van en la metadata de la sesión y de la suscripción, con la marca course_plan
 */
export function planSessionParams(input: PlanSessionInput): URLSearchParams {
  const meta = {
    mode: COURSE_PLAN_MODE,
    user_id: input.userId,
    product_id: input.productId,
    plan: input.plan,
    billing: input.billing,
  };
  const params = new URLSearchParams({
    mode: 'subscription',
    customer: input.customerId,
    'line_items[0][price]': input.stripePriceId,
    'line_items[0][quantity]': '1',
    'payment_method_types[0]': 'card',
    client_reference_id: input.userId,
    locale: 'es-419',
    expires_at: String(input.expiresAt),
    'custom_text[submit][message]': planNoticeText(input.billing),
    success_url: planResultUrl(input.appUrl, 'ok'),
    cancel_url: planResultUrl(input.appUrl, 'cancelado'),
  });
  for (const [key, value] of Object.entries(meta)) {
    params.set(`metadata[${key}]`, value);
    params.set(`subscription_data[metadata][${key}]`, value);
  }
  return params;
}

// ---------------------------------------------------------------------------------------------
// Crear la suscripción

export interface PlanCheckoutDeps {
  env: FunctionEnv;
  fetch: typeof fetch;
  now: () => number;
  log: (line: string) => void;
  authenticate: (authorization: string | null) => Promise<AuthenticatedUser | null>;
  checkoutContext: (userId: string) => Promise<CheckoutContext>;
  linkCustomer: (link: { userId: string; customerId: string }) => Promise<void>;
  rpc: CourseRpc;
}

type PlanCheckoutError =
  | 'invalid'
  | 'unauthorized'
  | 'unavailable'
  | 'no_price'
  | 'already_subscribed'
  | 'provider'
  | 'not_configured';

const ERROR_STATUS: Record<PlanCheckoutError, number> = {
  invalid: 400,
  unauthorized: 401,
  unavailable: 404,
  no_price: 409,
  already_subscribed: 409,
  provider: 502,
  not_configured: 503,
};

async function callRpc(rpc: CourseRpc, name: string, args: Json): Promise<CourseRpcResult> {
  try {
    return await rpc(name, args);
  } catch {
    return { ok: false, status: 0, code: 'network' };
  }
}

/** El campo de la metadata del producto de Stripe que dice de qué plan es. Lo pone la persona que crea el producto */
export const STRIPE_PRODUCT_PLAN_KEY = 'studiare_plan';

/**
 * Lee el Price en Stripe y comprueba que cobra lo que dice la base. Devuelve true si cuadra. Un Price que no existe,
 * está archivado, no es recurrente, es de otro intervalo, otra moneda, otro monto, de uso medido, con prueba
 * gratis, o cuyo producto no está activo ni marcado como de este plan, no se vende
 */
async function priceMatches(
  client: StripeClient,
  priceId: string,
  billing: PlanBilling,
  amountCents: number,
  plan: string,
  log: (line: string) => void,
): Promise<boolean> {
  const reply = await stripeCall(
    client,
    'GET',
    `/v1/prices/${encodeURIComponent(priceId)}`,
    new URLSearchParams({ 'expand[]': 'product' }),
  );
  if (!reply.ok) {
    log(`No se pudo leer el Price ${priceId}. ${stripeFailureLine(reply)}`);
    return false;
  }
  const recurring = asRecord(reply.body.recurring);
  const product = asRecord(reply.body.product);
  const matches =
    reply.body.active === true &&
    asString(reply.body.currency)?.toLowerCase() === 'mxn' &&
    asNumber(reply.body.unit_amount) === amountCents &&
    asString(recurring.interval) === billing &&
    (asNumber(recurring.interval_count) ?? 1) === 1 &&
    (asString(recurring.usage_type) ?? 'licensed') === 'licensed' &&
    (asNumber(recurring.trial_period_days) ?? 0) === 0 &&
    product.active === true &&
    asString(asRecord(product.metadata)[STRIPE_PRODUCT_PLAN_KEY]) === plan;
  if (!matches) {
    log(
      `El Price ${priceId} no cuadra con la base (activo, mxn, monto, intervalo ${billing}, sin uso medido ni prueba, producto activo con ${STRIPE_PRODUCT_PLAN_KEY} ${plan}). No se vende`,
    );
  }
  return matches;
}

/** Abre la suscripción de un plan y devuelve dónde pagar. Con el token de quien se suscribe, nunca con datos del cuerpo */
export async function handleCreatePlanCheckout(
  request: Request,
  deps: PlanCheckoutDeps,
): Promise<Response> {
  const cors = corsHeaders(deps.env, request.headers.get('origin'));
  const reply = (body: unknown, status: number) =>
    json(body, status, { ...cors, 'cache-control': 'no-store' });
  const fail = (error: PlanCheckoutError) => reply({ error }, ERROR_STATUS[error]);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);
  const user = await deps.authenticate(request.headers.get('authorization'));
  if (!user) return fail('unauthorized');

  const body = await readJsonRecord(request);
  const productId = body.productId;
  const billing = body.billing;
  if (!isUuid(productId) || !isPlanBilling(billing)) return fail('invalid');
  const appUrl = deps.env.APP_URL ?? '';
  const key = deps.env.STRIPE_SECRET_KEY ?? '';
  if (appUrl === '' || key === '') return fail('not_configured');
  const client: StripeClient = { key, fetch: deps.fetch };

  try {
    const opened = await callRpc(deps.rpc, 'open_plan_checkout', {
      p_user: user.id,
      p_product: productId,
      p_billing: billing,
    });
    if (!opened.ok) {
      deps.log(`open_plan_checkout falló ${String(opened.status)} ${opened.code}`);
      return fail('provider');
    }
    const row = asRecord(opened.data);
    if (row.ok !== true) {
      const reason = row.reason;
      return fail(
        reason === 'unavailable' || reason === 'no_price' || reason === 'already_subscribed'
          ? reason
          : 'provider',
      );
    }
    const plan = asString(row.plan);
    const priceId = asString(row.stripe_price_id);
    const amountCents = asNumber(row.amount_cents);
    if (!plan || !priceId || amountCents === null || amountCents <= 0) return fail('provider');
    if (!(await priceMatches(client, priceId, billing, Math.round(amountCents), plan, deps.log))) {
      return fail('provider');
    }

    let context: CheckoutContext;
    try {
      context = await deps.checkoutContext(user.id);
    } catch {
      deps.log('No se pudo leer checkout_context antes de abrir la suscripción de un plan');
      return fail('provider');
    }
    const known = context.customerId;
    let customerId = known ?? (await createStripeCustomer(client, user, deps, null));
    if (!customerId) return fail('provider');
    const paramsFor = (customer: string) =>
      planSessionParams({
        appUrl,
        userId: user.id,
        customerId: customer,
        productId,
        plan,
        billing,
        stripePriceId: priceId,
        expiresAt,
      });
    // La sesión vence en 35 a 65 minutos, no en las 24 horas de Stripe, y la llave de idempotencia es la misma para el
    // mismo alumno, plan, periodo y cliente dentro de cada ventana de 30 minutos. Un doble clic o dos pestañas
    // reciben la misma sesión, y no abren dos pagos
    const windowSeconds = 1800;
    const bucket = Math.floor(deps.now() / 1000 / windowSeconds);
    // Más 5 minutos de margen sobre el mínimo de 30 que pide Stripe, aun al final de la ventana
    const expiresAt = (bucket + 2) * windowSeconds + 300;
    const keyFor = (customer: string) =>
      `studiare-plan-${user.id}-${plan}-${billing}-${customer}-${String(bucket)}`;
    let created = await stripeCall(client, 'POST', '/v1/checkout/sessions', paramsFor(customerId), {
      idempotencyKey: keyFor(customerId),
    });
    // El cliente guardado puede ya no existir. Se crea otro y se reintenta una vez, como en el resto de pagos
    if (!created.ok && known && isMissingCustomer(created)) {
      customerId = await createStripeCustomer(client, user, deps, known);
      if (!customerId) return fail('provider');
      created = await stripeCall(client, 'POST', '/v1/checkout/sessions', paramsFor(customerId), {
        idempotencyKey: keyFor(customerId),
      });
    }
    if (!created.ok) {
      deps.log(`Stripe rechazó la suscripción de un plan. ${stripeFailureLine(created)}`);
      return fail('provider');
    }
    const url = asString(created.body.url);
    if (!url) {
      deps.log('Stripe creó la sesión de un plan sin dirección');
      return fail('provider');
    }
    return reply({ status: 'open', url }, 200);
  } catch (error) {
    const kind = error instanceof Error ? error.name : typeof error;
    deps.log(`No se pudo crear la suscripción de un plan. ${kind}`);
    return fail('provider');
  }
}

// ---------------------------------------------------------------------------------------------
// Avisos de Stripe

/** Un fallo de la base que Stripe debe reintentar */
class RetryLater extends Error {}

const done = (line: string) => text(line, 200);

/** Llama a la base. Un dato sin forma (22023) devuelve null. Cualquier otro fallo lanza para que Stripe reintente */
async function applyRpc(deps: CourseWebhookDeps, name: string, args: Json): Promise<Json | null> {
  const result = await callRpc(deps.rpc, name, args);
  if (result.ok) return asRecord(result.data);
  if (result.code === '22023') {
    deps.log(`${name} dijo que los datos no tienen forma`);
    return null;
  }
  deps.log(`${name} falló ${String(result.status)} ${result.code}`);
  throw new RetryLater(name);
}

/** El estado de Stripe en el de la base. null si no se conoce */
export function planStatusOf(
  status: unknown,
): 'incomplete' | 'active' | 'past_due' | 'ended' | null {
  switch (status) {
    case 'trialing':
    case 'active':
      return 'active';
    case 'incomplete':
      return 'incomplete';
    // unpaid sigue abierta en Stripe y se puede pagar. No se termina aquí, el acceso pagado vence por su fecha
    case 'past_due':
    case 'unpaid':
    case 'paused':
      return 'past_due';
    case 'canceled':
    case 'incomplete_expired':
      return 'ended';
    default:
      return null;
  }
}

/**
 * Un aviso de Stripe. null si no es de una suscripción de plan, y entonces sigue su camino de siempre. Si es de un
 * plan devuelve la respuesta para Stripe, 200 o 500
 */
export async function handleCoursePlanEvent(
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
        return await sessionCompleted(event, eventId, object, deps);
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        return await subscriptionEvent(event, eventId, type, object, deps);
      case 'invoice.paid':
      case 'invoice.payment_failed':
        return await invoiceEvent(event, eventId, type, object, deps);
      case 'charge.refunded':
        return object.refunded === true
          ? await reverseEvent(event, eventId, 'refund', idOf(object.payment_intent), {}, deps)
          : null;
      case 'charge.dispute.created':
        return await reverseEvent(
          event,
          eventId,
          'dispute_opened',
          idOf(object.payment_intent),
          { reason: asString(object.reason), status: asString(object.status) },
          deps,
        );
      case 'charge.dispute.closed':
        return asString(object.status) === 'lost'
          ? await reverseEvent(event, eventId, 'chargeback', idOf(object.payment_intent), {}, deps)
          : null;
      default:
        return null;
    }
  } catch (error) {
    if (error instanceof RetryLater) return text('No se pudo aplicar', 500);
    deps.log('Un aviso de plan falló sin una causa conocida');
    return text('No se pudo aplicar', 500);
  }
}

const payloadOf = (event: Json) => storedEvent(event);

async function sessionCompleted(
  event: Json,
  eventId: string,
  session: Json,
  deps: CourseWebhookDeps,
): Promise<Response | null> {
  const metadata = asRecord(session.metadata);
  if (metadata.mode !== COURSE_PLAN_MODE) return null;
  const ref = idOf(session.subscription);
  const userId = metadata.user_id;
  const plan = asString(metadata.plan);
  if (!ref || !isUuid(userId) || !plan) {
    deps.log('Aviso de plan sin suscripción, alumno o plan válidos en checkout.session.completed');
    return done('Ignorado');
  }
  const opened = await applyRpc(deps, 'course_subscription_open', {
    p_ref: ref,
    p_user: userId,
    p_plan: plan,
    p_customer: idOf(session.customer),
    p_event_id: eventId,
    p_payload: payloadOf(event),
  });
  return done(asString(opened?.status) ?? 'Ignorado');
}

async function subscriptionEvent(
  event: Json,
  eventId: string,
  type: string,
  sub: Json,
  deps: CourseWebhookDeps,
): Promise<Response | null> {
  const metadata = asRecord(sub.metadata);
  if (metadata.mode !== COURSE_PLAN_MODE) return null;
  const ref = asString(sub.id);
  if (!ref) return done('Ignorado');
  const status = type === 'customer.subscription.deleted' ? 'ended' : planStatusOf(sub.status);
  if (!status) {
    deps.log(`Estado de suscripción de plan desconocido en ${ref}`);
    return done('Ignorado');
  }
  const item = asRecord(asArray(asRecord(sub.items).data)[0]);
  const cancelAt = asNumber(sub.cancel_at);
  const userId = metadata.user_id;
  const applied = await applyRpc(deps, 'course_subscription_sync', {
    p_ref: ref,
    p_status: status,
    p_period_start: unixToIso(item.current_period_start) ?? unixToIso(sub.current_period_start),
    p_period_end: unixToIso(item.current_period_end) ?? unixToIso(sub.current_period_end),
    // Cancelar al final del periodo, o una cancelación ya agendada para una fecha
    p_cancel_at_period_end:
      sub.cancel_at_period_end === true || (cancelAt !== null && status !== 'ended'),
    p_event_at: unixToIso(event.created),
    p_user: isUuid(userId) ? userId : null,
    p_plan: asString(metadata.plan),
    p_customer: idOf(sub.customer),
    p_event_id: eventId,
    p_payload: payloadOf(event),
  });
  return done(asString(applied?.status) ?? 'Ignorado');
}

/** La suscripción de Stripe, para decidir por su metadata. Si no se puede leer lanza, y se contesta 500 */
async function readSubscription(ref: string, deps: CourseWebhookDeps): Promise<Json> {
  const key = deps.env.STRIPE_SECRET_KEY ?? '';
  if (key === '') {
    deps.log('Falta STRIPE_SECRET_KEY para leer la suscripción de una factura. Stripe reintentará');
    throw new RetryLater('suscripción');
  }
  const reply = await stripeCall(
    { key, fetch: deps.fetch },
    'GET',
    `/v1/subscriptions/${encodeURIComponent(ref)}`,
  );
  if (!reply.ok) {
    deps.log(`No se pudo leer la suscripción ${ref}. ${stripeFailureLine(reply)}`);
    throw new RetryLater('suscripción');
  }
  return reply.body;
}

/**
 * El Price de Stripe que se cobró en una factura. Sale de la línea (pricing.price_details.price en la forma nueva,
 * price.id en la anterior). Si la línea no lo trae se lee de la suscripción (items.data[0].price.id)
 */
async function priceOfInvoice(
  lines: Json[],
  ref: string,
  deps: CourseWebhookDeps,
): Promise<string | null> {
  for (const line of lines) {
    const details = asRecord(asRecord(line.pricing).price_details);
    const price = idOf(details.price) ?? idOf(line.price) ?? idOf(asRecord(line.plan));
    if (price) return price;
  }
  const sub = await readSubscription(ref, deps);
  return idOf(asRecord(asArray(asRecord(sub.items).data)[0]).price);
}

/**
 * Un reembolso total, un contracargo abierto o uno perdido. Ubica la factura por el PaymentIntent, como el camino del
 * ENARM, y la base la busca entre las facturas de planes. Si no es de un plan devuelve null y el aviso sigue su camino
 */
async function reverseEvent(
  event: Json,
  eventId: string,
  kind: 'refund' | 'chargeback' | 'dispute_opened',
  intent: string | null,
  detail: Json,
  deps: CourseWebhookDeps,
): Promise<Response | null> {
  if (!intent) return null;
  const key = deps.env.STRIPE_SECRET_KEY ?? '';
  if (key === '') return null;
  const lookup = await stripeCall(
    { key, fetch: deps.fetch },
    'GET',
    '/v1/invoice_payments',
    invoicePaymentParams(intent),
  );
  if (!lookup.ok) {
    deps.log(`No se pudo buscar la factura del cobro ${intent}. ${stripeFailureLine(lookup)}`);
    throw new RetryLater('factura del cobro');
  }
  const invoiceId = invoiceOfPayments(lookup.body);
  if (!invoiceId) return null;
  const reversed = await applyRpc(deps, 'course_subscription_reverse_invoice', {
    p_invoice: invoiceId,
    p_kind: kind,
    p_event_id: eventId,
    p_payload: payloadOf(event),
    p_detail: detail,
  });
  const status = asString(reversed?.status);
  if (!status) return null;
  if (status === 'not_found') {
    // La base no conoce la factura. Si en Stripe es de una suscripción de plan, el invoice.paid todavía está en
    // reintentos y este aviso no puede caer al camino del ENARM. Se contesta 500 para que Stripe reintente
    if (await invoiceIsOfPlan(invoiceId, deps)) {
      deps.log(
        `La factura ${invoiceId} es de un plan y la base aún no la conoce. Stripe reintentará`,
      );
      throw new RetryLater('factura de plan sin pago aplicado');
    }
    return null;
  }
  deps.log(`Aviso ${kind} de la factura ${invoiceId} de un plan quedó como ${status}`);
  return done(status);
}

/** Si la factura de Stripe es de una suscripción de plan, por su metadata o por la de su suscripción */
async function invoiceIsOfPlan(invoiceId: string, deps: CourseWebhookDeps): Promise<boolean> {
  const key = deps.env.STRIPE_SECRET_KEY ?? '';
  const reply = await stripeCall(
    { key, fetch: deps.fetch },
    'GET',
    `/v1/invoices/${encodeURIComponent(invoiceId)}`,
  );
  if (!reply.ok) {
    deps.log(`No se pudo leer la factura ${invoiceId}. ${stripeFailureLine(reply)}`);
    throw new RetryLater('factura');
  }
  const found = invoiceSubscription(reply.body);
  if (found.metadata.mode === COURSE_PLAN_MODE) return true;
  if (!found.ref) return false;
  const sub = await readSubscription(found.ref, deps);
  return asRecord(sub.metadata).mode === COURSE_PLAN_MODE;
}

/** La suscripción de una factura, en la forma nueva (parent) y en la anterior */
function invoiceSubscription(invoice: Json): { ref: string | null; metadata: Json } {
  const parent = asRecord(asRecord(invoice.parent).subscription_details);
  const legacy = asRecord(invoice.subscription_details);
  const first = asRecord(asArray(asRecord(invoice.lines).data)[0]);
  const lineParent = asRecord(asRecord(first.parent).subscription_item_details);
  const ref =
    idOf(parent.subscription) ?? idOf(invoice.subscription) ?? idOf(lineParent.subscription);
  const metadata = [parent.metadata, legacy.metadata, first.metadata]
    .map(asRecord)
    .find((candidate) => candidate.mode === COURSE_PLAN_MODE);
  return { ref, metadata: metadata ?? asRecord(parent.metadata) };
}

async function invoiceEvent(
  event: Json,
  eventId: string,
  type: string,
  invoice: Json,
  deps: CourseWebhookDeps,
): Promise<Response | null> {
  const found = invoiceSubscription(invoice);
  const { ref } = found;
  let metadata = found.metadata;
  if (!ref) return null;
  if (metadata.mode !== COURSE_PLAN_MODE) {
    // Algunas versiones no traen la metadata de la suscripción en la factura. Primero se sabe por la base
    const known = await callRpc(deps.rpc, 'course_subscription_exists', { p_ref: ref });
    if (!known.ok) {
      deps.log(`course_subscription_exists falló ${String(known.status)} ${known.code}`);
      throw new RetryLater('course_subscription_exists');
    }
    if (known.data !== true) {
      // Si la base aún no la conoce (el pago llegó antes que el alta) se lee la suscripción en Stripe y se decide
      // por su metadata. Si no se puede leer se contesta 500 y Stripe reintenta, nunca se deja al camino del ENARM
      const sub = await readSubscription(ref, deps);
      metadata = asRecord(sub.metadata);
      if (metadata.mode !== COURSE_PLAN_MODE) return null;
    }
  }
  const eventAt = unixToIso(event.created);
  if (type === 'invoice.payment_failed') {
    const failed = await applyRpc(deps, 'course_subscription_payment_failed', {
      p_ref: ref,
      p_event_at: eventAt,
      p_event_id: eventId,
      p_payload: payloadOf(event),
    });
    return done(asString(failed?.status) ?? 'Ignorado');
  }
  const lines = asArray(asRecord(invoice.lines).data).map(asRecord);
  const starts = lines
    .map((line) => asNumber(asRecord(line.period).start))
    .filter((value): value is number => value !== null);
  const ends = lines
    .map((line) => asNumber(asRecord(line.period).end))
    .filter((value): value is number => value !== null);
  const invoiceId = asString(invoice.id);
  const amount = asNumber(invoice.amount_paid);
  if (!invoiceId || ends.length === 0 || amount === null) {
    deps.log(`La factura de la suscripción ${ref} no trae periodo, id o monto. No se da acceso`);
    return done('Sin periodo');
  }
  const userId = metadata.user_id;
  const paidAt = asNumber(asRecord(invoice.status_transitions).paid_at) ?? asNumber(event.created);
  const price = await priceOfInvoice(lines, ref, deps);
  const paid = await applyRpc(deps, 'course_subscription_paid', {
    p_ref: ref,
    p_invoice: invoiceId,
    p_amount_cents: Math.round(amount),
    p_currency: asString(invoice.currency),
    p_period_start: starts.length > 0 ? unixToIso(Math.min(...starts)) : null,
    p_period_end: unixToIso(Math.max(...ends)),
    p_paid_at: unixToIso(paidAt),
    p_user: isUuid(userId) ? userId : null,
    p_plan: asString(metadata.plan),
    p_customer: idOf(invoice.customer),
    p_event_id: eventId,
    p_payload: payloadOf(event),
    p_price: price,
    p_event_at: eventAt,
  });
  const status = asString(paid?.status) ?? 'Ignorado';
  if (status !== 'granted' && status !== 'duplicate' && status !== 'stale') {
    deps.log(
      `El pago ${invoiceId} de la suscripción ${ref} quedó como ${status}. Revísalo en Stripe`,
    );
  }
  return done(status);
}

// ---------------------------------------------------------------------------------------------
// Portal

export interface PlanPortalDeps {
  env: FunctionEnv;
  fetch: typeof fetch;
  log: (line: string) => void;
  checkoutContext: (userId: string) => Promise<CheckoutContext>;
  rpc: CourseRpc;
}

/**
 * El portal de Stripe de quien tiene una suscripción de plan. El cliente sale de la base y nunca del navegador.
 * Usa su propia configuración del portal (STRIPE_PORTAL_CONFIG_COURSE_PLAN), que debe permitir solo cancelar, cambiar
 * la tarjeta y ver facturas. Sin ella no se abre, porque la de omisión de Stripe deja elegir otros precios
 */
export async function openCoursePlanPortal(
  user: AuthenticatedUser,
  deps: PlanPortalDeps,
  cors: Record<string, string>,
): Promise<Response> {
  const key = deps.env.STRIPE_SECRET_KEY ?? '';
  const appUrl = deps.env.APP_URL ?? '';
  const configuration = (deps.env.STRIPE_PORTAL_CONFIG_COURSE_PLAN ?? '').trim();
  if (key === '' || appUrl === '') return json({ error: 'not_configured' }, 503, cors);
  if (configuration === '') {
    deps.log(
      'Falta STRIPE_PORTAL_CONFIG_COURSE_PLAN. El portal de planes no se abre sin su configuración, porque la de Stripe por omisión deja elegir cualquier precio',
    );
    return json({ error: 'not_configured' }, 503, cors);
  }
  const found = await callRpc(deps.rpc, 'course_subscription_of_user', { p_user: user.id });
  if (!found.ok) {
    deps.log(`course_subscription_of_user falló ${String(found.status)} ${found.code}`);
    return json({ error: 'provider' }, 502, cors);
  }
  const row = asRecord(found.data);
  if (asString(row.plan) === null) return json({ error: 'no_subscription' }, 404, cors);
  let customer = asString(row.customer_id);
  if (customer === null) {
    try {
      customer = (await deps.checkoutContext(user.id)).customerId;
    } catch {
      deps.log('No se pudo leer checkout_context antes de abrir el portal de un plan');
      return json({ error: 'provider' }, 502, cors);
    }
  }
  if (customer === null) return json({ error: 'no_customer' }, 404, cors);
  try {
    const reply = await stripeCall(
      { key, fetch: deps.fetch },
      'POST',
      '/v1/billing_portal/sessions',
      new URLSearchParams({
        customer,
        configuration,
        return_url: planResultUrl(appUrl, 'portal'),
        locale: 'es-419',
      }),
    );
    if (!reply.ok) {
      deps.log(`Stripe rechazó el portal de un plan. ${stripeFailureLine(reply)}`);
      return json({ error: 'provider' }, 502, cors);
    }
    const url = asString(reply.body.url);
    return url ? json({ url }, 200, cors) : json({ error: 'provider' }, 502, cors);
  } catch {
    deps.log('Sin red hacia Stripe al abrir el portal de un plan');
    return json({ error: 'provider' }, 502, cors);
  }
}
