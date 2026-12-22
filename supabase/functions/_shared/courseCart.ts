// Carrito de cursos con una sola orden de pago y cupones (migraciones 20270102000001_coupons.sql y
// 20270102000002_course_cart.sql, docs/CARRITO_Y_CUPONES.md). Dos manejadores sin Deno, probados con Vitest
//   handleCreateCartCheckout  create-cart-checkout. Abre la compra en la base y una sola sesión de Stripe, o una
//                             preferencia de Mercado Pago con method mercadopago (courseCartMercadoPago.ts)
//   handleCartEvent           los avisos de Stripe de una compra del carrito. payment-webhook-stripe lo llama antes
//                             que handleCourseEvent, y lo que no es de un carrito sigue su camino de siempre
//
// Reglas que se cumplen aquí
//   - Quién compra sale del token. Los precios y el descuento salen de la base (open_course_checkout), nunca del
//     navegador. El navegador solo dice qué productos, con qué forma de pago, qué código escribió y qué total vio
//   - card, oxxo y spei van con Stripe y piden STRIPE_SECRET_KEY. mercadopago pide MERCADOPAGO_ACCESS_TOKEN y la
//     bandera courseMercadoPago, que revisa la base (not_configured). Una compra con sesión de la otra pasarela
//     contesta pending_overlap
//   - Stripe recibe un renglón por curso con su monto ya descontado. Nunca allow_promotion_codes ni descuentos de
//     Stripe, porque cambiarían el monto y la base rechazaría el pago. La suma de los renglones es el total de la base
//   - De Stripe solo se abren los botones de Apple Pay y Google Pay (ui wallet). La página de Stripe con tarjeta, OXXO o
//     SPEI está cerrada mientras COURSE_STRIPE_HOSTED no valga true (decisión de Ricardo del 21 de diciembre de 2026)
//   - Una compra que el cupón y los créditos dejan en 0 no pasa por ninguna pasarela. La base la calcula, la liquida y da el
//     acceso al abrirla (20270204000001), y aquí solo se contesta paid. Un 0 que mande el navegador no vale nada si la
//     base no llega al mismo total
//   - Una compra pendiente solo se cierra por lo que dice Stripe de su sesión, igual que la orden suelta (B1)
//   - Si otra compra en espera del alumno estorba (cambió su carrito, su cupón o su forma de pago), primero se cancela en
//     su pasarela y luego se cierra en la base, nunca al revés (resolveBlocking). Una ficha de OXXO o una transferencia
//     por pagar no se cancela sola. El alumno lo pide con discardCheckoutId. Un pago en camino no se toca
//   - El acceso lo da la base (settle_course_checkout) con el monto y la moneda que cobró Stripe. Un aviso repetido
//     no duplica nada
//   - Un reembolso de una sola hija (course-refund manda el monto y metadata mode course_cart) revierte solo esa hija.
//     El reembolso total del cobro o un contracargo perdido por el total revierten toda la compra
//   - Un fallo de la base o de Stripe contesta 500 para que Stripe reintente. El registro lleva ids y estados
import { isUuid, type AuthenticatedUser, type CheckoutContext } from './billingTypes.ts';
import {
  callRpc,
  cancelIntent,
  courseStripeHosted,
  COURSE_CARD_SESSION_MINUTES,
  COURSE_RESULT_PATH,
  courseNoticeText,
  expireSession,
  isCourseMethod,
  PAYMENT_METHOD_TYPE,
  readSession,
  type CourseCheckoutDeps,
  type CourseMethod,
  type CourseWebhookDeps,
} from './courseCheckout.ts';
import { freeCartPreference, mercadoPagoCartTurn } from './courseCartMercadoPago.ts';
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

/** El tope de productos que acepta la función. La base aplica el suyo (maxItems del ajuste course_cart) */
export const CART_MAX_PRODUCTS = 50;

/**
 * Cómo se paga el carrito. Las tres de Stripe (CourseMethod) y Mercado Pago, donde el alumno elige tarjeta, OXXO,
 * SPEI o saldo. Es un tipo aparte para que lo de Stripe, con registros por CourseMethod, no cambie
 */
export type CartMethod = CourseMethod | 'mercadopago';
export const isCartMethod = (value: unknown): value is CartMethod =>
  value === 'mercadopago' || isCourseMethod(value);
/** Un código de cupón como lo guarda la base. La base lo pasa a mayúsculas */
const COUPON_CODE = /^[A-Za-z0-9-]{1,40}$/;

/** El regreso a la app de una compra del carrito */
export function cartResultUrl(appUrl: string, checkoutId: string, state?: 'cancelado'): string {
  const target = new URL(appUrl);
  target.pathname = `${target.pathname.replace(/\/+$/, '')}${COURSE_RESULT_PATH}`;
  target.searchParams.set('carrito', checkoutId);
  if (state) target.searchParams.set('estado', state);
  return target.toString();
}

// ---------------------------------------------------------------------------------------------
// La sesión de pago

export interface CartLine {
  orderId: string;
  productId: string;
  title: string;
  /** Lo que cobra el renglón, ya con su parte del descuento, en centavos */
  amountCents: number;
  discountCents: number;
  /** Los créditos por invitar que cubren parte del renglón, en centavos. Ya vienen restados de amountCents */
  creditsCents: number;
}

export interface CartSessionInput {
  appUrl: string;
  userId: string;
  customerId: string;
  checkoutId: string;
  method: CourseMethod;
  lines: readonly CartLine[];
  couponCode: string | null;
  oxxoExpiresDays: number;
  nowMs: number;
  /**
   * Los botones de Apple Pay y Google Pay dentro del carrito (bandera courseWallets). La misma sesión de tarjeta con
   * ui_mode elements. Ese modo no admite custom_text, success_url ni cancel_url, y regresa por return_url solo si un
   * método pide salir de la página
   */
  wallet?: boolean;
}

/**
 * La sesión de una compra del carrito. mode payment, un renglón price_data por orden hija con su monto ya
 * descontado (la suma es el total de la compra), solo el método elegido, sin códigos de promoción y sin impuesto
 * automático. La compra, el alumno y el cupón van en la metadata de la sesión y del cobro
 */
export function cartSessionParams(input: CartSessionInput): URLSearchParams {
  const params = new URLSearchParams({
    mode: 'payment',
    customer: input.customerId,
    'allowed_payment_method_types[0]': PAYMENT_METHOD_TYPE[input.method],
    client_reference_id: input.userId,
    'metadata[checkout_id]': input.checkoutId,
    'metadata[user_id]': input.userId,
    'metadata[mode]': 'course_cart',
    'metadata[method]': input.method,
    'payment_intent_data[metadata][checkout_id]': input.checkoutId,
    'payment_intent_data[metadata][user_id]': input.userId,
    'payment_intent_data[metadata][mode]': 'course_cart',
    'payment_intent_data[metadata][method]': input.method,
    locale: 'es-419',
    'custom_text[submit][message]': courseNoticeText(input.method),
    success_url: cartResultUrl(input.appUrl, input.checkoutId),
    cancel_url: cartResultUrl(input.appUrl, input.checkoutId, 'cancelado'),
  });
  if (input.couponCode) {
    params.set('metadata[coupon]', input.couponCode);
    params.set('payment_intent_data[metadata][coupon]', input.couponCode);
  }
  if (input.wallet && input.method === 'card') {
    params.delete('custom_text[submit][message]');
    params.delete('success_url');
    params.delete('cancel_url');
    params.set('ui_mode', 'elements');
    params.set('return_url', cartResultUrl(input.appUrl, input.checkoutId));
    params.set('metadata[ui]', 'wallet');
  }
  input.lines.forEach((line, index) => {
    const prefix = `line_items[${String(index)}]`;
    params.set(`${prefix}[price_data][currency]`, 'mxn');
    params.set(`${prefix}[price_data][unit_amount]`, String(line.amountCents));
    params.set(`${prefix}[price_data][product_data][name]`, line.title.slice(0, 250));
    const notes = [
      ...(line.discountCents > 0 && input.couponCode
        ? [`Incluye el descuento del cupón ${input.couponCode}`]
        : []),
      ...(line.creditsCents > 0
        ? [`Ya descontamos ${String(line.creditsCents / 100)} de tus créditos`]
        : []),
    ];
    if (notes.length > 0) {
      params.set(`${prefix}[price_data][product_data][description]`, notes.join('. '));
    }
    params.set(`${prefix}[quantity]`, '1');
  });
  if (input.method === 'card') {
    params.set(
      'expires_at',
      String(Math.floor(input.nowMs / 1000) + COURSE_CARD_SESSION_MINUTES * 60),
    );
  } else if (input.method === 'oxxo') {
    params.set('payment_method_options[oxxo][expires_after_days]', String(input.oxxoExpiresDays));
    params.set('metadata[oxxo_days]', String(input.oxxoExpiresDays));
  } else {
    params.set('payment_method_options[customer_balance][funding_type]', 'bank_transfer');
    params.set('payment_method_options[customer_balance][bank_transfer][type]', 'mx_bank_transfer');
  }
  return params;
}

// ---------------------------------------------------------------------------------------------
// Crear el pago

type CartError =
  | 'invalid'
  | 'unauthorized'
  | 'unavailable'
  | 'no_price'
  | 'already_owned'
  | 'pending_overlap'
  | 'cart_overlap'
  | 'too_many_items'
  | 'coupon_invalid'
  | 'price_changed'
  | 'method_limit'
  | 'min_charge'
  | 'provider'
  | 'not_configured';

const ERROR_STATUS: Record<CartError, number> = {
  invalid: 400,
  unauthorized: 401,
  unavailable: 404,
  no_price: 409,
  already_owned: 409,
  pending_overlap: 409,
  cart_overlap: 409,
  too_many_items: 400,
  coupon_invalid: 422,
  price_changed: 409,
  method_limit: 409,
  min_charge: 409,
  provider: 502,
  not_configured: 503,
};

/** Lo que la base deja ver al navegador junto con el error. Nada más pasa */
const COUPON_REASONS = new Set([
  'not_found',
  'inactive',
  'not_started',
  'expired',
  'exhausted',
  'user_limit',
  'not_applicable',
  'too_many_attempts',
]);

interface OpenedCart {
  checkoutId: string;
  method: CartMethod;
  /** 0 solo si los créditos cubrieron todo, y entonces ya está pagada */
  amountCents: number;
  /** La sesión de Stripe o el id de la preferencia de Mercado Pago */
  sessionId: string | null;
  couponCode: string | null;
  lines: CartLine[];
}

/** Una compra que se cobra con Stripe */
type StripeCart = OpenedCart & { method: CourseMethod };

/** La compra (o la orden suelta) en espera que no deja abrir esta. La sesión es del servidor y no se reenvía */
interface Blocking {
  checkoutId: string | null;
  orderId: string | null;
  sessionId: string;
  viaMercadoPago: boolean;
  method: string | null;
}

type OpenResult =
  | { ok: true; cart: OpenedCart }
  | { ok: false; error: CartError; extra: Json; blocking: Blocking | null };

/** El blocking de open_course_checkout (20270201000001). null en una base que todavía no lo contesta */
function parseBlocking(value: unknown): Blocking | null {
  const row = asRecord(value);
  const sessionId = asString(row.session_id);
  const checkoutId = isUuid(row.checkout_id) ? row.checkout_id : null;
  const orderId = isUuid(row.order_id) ? row.order_id : null;
  if (!sessionId || (checkoutId === null) === (orderId === null)) return null;
  return {
    checkoutId,
    orderId,
    sessionId,
    viaMercadoPago: row.provider === 'mercadopago',
    method: asString(row.method),
  };
}

function parseLines(value: unknown): CartLine[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const lines: CartLine[] = [];
  for (const item of value) {
    const row = asRecord(item);
    const amount = asNumber(row.amount_cents);
    const discount = asNumber(row.discount_cents) ?? 0;
    const title = asString(row.title);
    if (
      !isUuid(row.order_id) ||
      !isUuid(row.product_id) ||
      !title ||
      amount === null ||
      !Number.isInteger(amount) ||
      amount < 0
    ) {
      return null;
    }
    lines.push({
      orderId: row.order_id,
      productId: row.product_id,
      title,
      amountCents: amount,
      discountCents: Math.max(0, Math.round(discount)),
      creditsCents: Math.max(0, Math.round(asNumber(row.credits_cents) ?? 0)),
    });
  }
  return lines;
}

function parseOpened(data: unknown): OpenResult {
  const row = asRecord(data);
  if (row.ok !== true) {
    const reason = asString(row.reason);
    const extra: Json = {};
    if (isUuid(row.product_id)) extra.productId = row.product_id;
    if (reason === 'price_changed') {
      const cents = asNumber(row.amount_cents);
      if (cents !== null) extra.amountCents = cents;
    }
    if (reason === 'coupon_invalid') {
      const why = asString(row.coupon_reason);
      extra.couponReason = why && COUPON_REASONS.has(why) ? why : 'not_found';
    }
    // not_configured es la bandera courseMercadoPago apagada. Se contesta 503 como sin llaves
    if (reason && reason !== 'provider' && reason in ERROR_STATUS) {
      return {
        ok: false,
        error: reason as CartError,
        extra,
        blocking: parseBlocking(row.blocking),
      };
    }
    return { ok: false, error: 'provider', extra: {}, blocking: null };
  }
  const amount = asNumber(row.amount_cents);
  const checkoutId = asString(row.checkout_id);
  const lines = parseLines(row.lines);
  if (
    !isUuid(checkoutId) ||
    !isCartMethod(row.method) ||
    amount === null ||
    amount < 0 ||
    // Un total de 0 solo vale si la base ya la liquidó. Con cobro, ningún renglón va en 0
    (amount === 0 ? row.status !== 'paid' : lines?.some((line) => line.amountCents === 0)) ||
    lines?.reduce((sum, line) => sum + line.amountCents, 0) !== amount
  ) {
    return { ok: false, error: 'provider', extra: {}, blocking: null };
  }
  return {
    ok: true,
    cart: {
      checkoutId,
      method: row.method,
      amountCents: amount,
      sessionId: asString(row.checkout_session_id),
      couponCode: asString(row.coupon_code),
      lines,
    },
  };
}

interface CartRequest {
  productIds: string[];
  method: CartMethod;
  couponCode: string | null;
  /** El alumno vio su total con créditos. Cuántos se usan lo decide la base */
  useCredits: boolean;
  /** El total que vio. 0 solo con créditos */
  expectedCents: number;
  /** Solo con card. Pide la sesión de los botones de Apple Pay y Google Pay y contesta su secreto */
  wallet: boolean;
  /**
   * La compra anterior de los botones que el navegador ya no va a usar (cambió el carrito o eligió Mercado Pago).
   * Su sesión sin pagar se vence antes de abrir la nueva, para que no la bloquee con pending_overlap
   */
  release: Omit<CartRequest, 'release' | 'wallet' | 'method' | 'discardId'> | null;
  /** La compra con ficha por pagar que el alumno dijo que ya no va a pagar. Solo esa se cancela */
  discardId: string | null;
}

function readReleaseRequest(value: unknown): CartRequest['release'] | 'invalid' {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) return 'invalid';
  // Sin release ni ui adentro, para que no se encadene
  const read = readCartRequest({
    ...(value as Json),
    method: 'card',
    release: null,
    ui: null,
    discardCheckoutId: null,
  });
  // Una compra en 0 no tiene sesión que liberar, y pedirla la compraría
  if (!read || read.expectedCents === 0) return 'invalid';
  return {
    productIds: read.productIds,
    couponCode: read.couponCode,
    useCredits: read.useCredits,
    expectedCents: read.expectedCents,
  };
}

function readCartRequest(body: Json): CartRequest | null {
  const ids = body.productIds;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > CART_MAX_PRODUCTS) return null;
  if (!ids.every((id) => isUuid(id))) return null;
  const productIds = ids.map((id) => id.toLowerCase());
  if (new Set(productIds).size !== productIds.length) return null;
  if (!isCartMethod(body.method)) return null;
  const rawCode = body.couponCode;
  let couponCode: string | null = null;
  if (typeof rawCode === 'string' && rawCode.trim() !== '') {
    if (!COUPON_CODE.test(rawCode.trim())) return null;
    couponCode = rawCode.trim().toUpperCase();
  } else if (rawCode !== undefined && rawCode !== null && rawCode !== '') {
    return null;
  }
  const useCredits = body.useCredits ?? false;
  if (typeof useCredits !== 'boolean') return null;
  const expected = body.expectedTotalCents;
  if (typeof expected !== 'number' || !Number.isInteger(expected) || expected < 0) return null;
  if (expected === 0 && !useCredits) return null;
  const ui = body.ui;
  if (ui !== undefined && ui !== null && ui !== 'wallet') return null;
  const wallet = ui === 'wallet';
  // Los botones abren su sesión al mostrarse. Con un total de 0 eso compraría sin que el alumno confirme
  if (wallet && (body.method !== 'card' || expected === 0)) return null;
  const release = readReleaseRequest(body.release);
  if (release === 'invalid') return null;
  const discard = body.discardCheckoutId ?? null;
  if (discard !== null && !isUuid(discard)) return null;
  return {
    productIds,
    method: body.method,
    couponCode,
    useCredits,
    expectedCents: expected,
    wallet,
    release,
    discardId: discard === null ? null : discard.toLowerCase(),
  };
}

/** Crea la compra del carrito y devuelve dónde pagar. Con el token de quien compra */
export async function handleCreateCartCheckout(
  request: Request,
  deps: CourseCheckoutDeps,
): Promise<Response> {
  const cors = corsHeaders(deps.env, request.headers.get('origin'));
  const reply = (body: unknown, status: number) =>
    json(body, status, { ...cors, 'cache-control': 'no-store' });
  const fail = (error: CartError, extra: Json = {}) =>
    reply({ error, ...extra }, ERROR_STATUS[error]);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);
  const user = await deps.authenticate(request.headers.get('authorization'));
  if (!user) return fail('unauthorized');

  const input = readCartRequest(await readJsonRecord(request));
  if (!input) return fail('invalid');
  const viaMercadoPago = input.method === 'mercadopago';
  const appUrl = deps.env.APP_URL ?? '';
  const key = deps.env.STRIPE_SECRET_KEY ?? '';
  const mercadoPagoToken = deps.env.MERCADOPAGO_ACCESS_TOKEN ?? '';
  // El alumno vio 0. Si la base llega al mismo total no se usa ninguna pasarela
  const free = input.expectedCents === 0;
  if (!free && (appUrl === '' || (viaMercadoPago ? mercadoPagoToken : key) === '')) {
    return fail('not_configured');
  }
  // La página de Stripe está cerrada. De Stripe solo se abren los botones de Apple Pay y Google Pay
  if (!free && !viaMercadoPago && !input.wallet && !courseStripeHosted(deps.env)) {
    return fail('not_configured');
  }
  const client: StripeClient = { key, fetch: deps.fetch };
  const pending = (cart: OpenedCart) =>
    reply({ status: 'pending_payment', checkoutId: cart.checkoutId, method: cart.method }, 200);
  // Las que ya se intentaron liberar en esta petición. Cada una se intenta una sola vez
  const tried = new Set<string>();

  let freedCard = false;
  try {
    if (input.release && key !== '') {
      // Lo que diga no cambia esta compra. Si no se pudo vencer, la base contesta pending_overlap como antes
      await freeOpenCardSession(
        { ...input.release, method: 'card', wallet: true, release: null, discardId: null },
        user.id,
        client,
        deps,
      );
    }
    for (let turn = 0; turn < 3; turn += 1) {
      const opened = await callRpc(deps, 'open_course_checkout', {
        p_user: user.id,
        p_products: input.productIds,
        p_method: input.method,
        p_coupon: input.couponCode,
        p_expected_cents: input.expectedCents,
        // Solo viaja cuando se usan, para que la función sirva igual en una base sin los créditos (20270115000001)
        ...(input.useCredits ? { p_use_credits: true } : {}),
      });
      if (!opened.ok) {
        deps.log(`open_course_checkout falló ${String(opened.status)} ${opened.code}`);
        return fail('provider');
      }
      const result = parseOpened(opened.data);
      if (
        !result.ok &&
        result.blocking &&
        !tried.has(result.blocking.sessionId) &&
        tried.size < 5
      ) {
        // La base dice cuál compra estorba. Se cancela en su pasarela, se cierra y se vuelve a abrir la nueva. Liberar
        // no gasta una vuelta, y el tope de cinco evita que se encadene
        const { blocking } = result;
        tried.add(blocking.sessionId);
        const id = blocking.checkoutId ?? blocking.orderId;
        const freed = await resolveBlocking(
          blocking,
          input.discardId !== null && input.discardId === id?.toLowerCase(),
          client,
          mercadoPagoToken,
          deps,
        );
        if (freed === 'freed') {
          turn -= 1;
          continue;
        }
        if (freed === 'none') return fail('provider');
        // Con pago en camino, o con una ficha que el alumno no ha dicho que descarta. Con el id, la app lo lleva a verla
        return fail('pending_overlap', {
          ...(blocking.checkoutId === null
            ? { orderId: blocking.orderId }
            : { checkoutId: blocking.checkoutId }),
          ...(freed === 'voucher' ? { voucher: true } : {}),
        });
      }
      if (
        !result.ok &&
        result.error === 'pending_overlap' &&
        viaMercadoPago &&
        !free &&
        !freedCard
      ) {
        // Lo nuevo con courseWallets. Los botones de Apple Pay y Google Pay abren una sesión de tarjeta en cuanto se
        // muestran. Si el alumno elige después Mercado Pago, esa sesión sin pagar se vence y la compra se cierra,
        // y se intenta otra vez. Solo una vez por petición
        freedCard = true;
        const freed = await freeOpenCardSession(input, user.id, client, deps);
        if (freed === 'freed') continue;
        if (freed === 'paid') return fail('pending_overlap');
      }
      if (
        !result.ok &&
        result.error === 'pending_overlap' &&
        !viaMercadoPago &&
        !free &&
        mercadoPagoToken !== '' &&
        !freedCard
      ) {
        // Al revés. El alumno abrió Mercado Pago, regresó y ahora paga con Apple Pay, Google Pay o tarjeta. Si la
        // preferencia no tiene ningún pago vivo se vence, la compra se cierra y se intenta otra vez. Solo una vez
        freedCard = true;
        const freed = await freeOpenMercadoPago(input, user.id, mercadoPagoToken, deps);
        if (freed === 'freed') continue;
        if (freed === 'paid' || freed === 'voucher') return fail('pending_overlap');
      }
      if (!result.ok) return fail(result.error, result.extra);
      const openedCart = result.cart;
      // Los créditos cubrieron todo. La base ya la liquidó y ya dio el acceso, también si es la repetición de un clic
      if (openedCart.amountCents === 0) {
        return reply({ status: 'paid', checkoutId: openedCart.checkoutId }, 200);
      }

      if ((openedCart.method === 'mercadopago') !== viaMercadoPago) {
        // La compra es de la otra pasarela. La base ya contesta pending_overlap si tiene sesión, y si no la tiene la
        // cancela y abre otra. Esto es la red por si no lo hiciera
        if (openedCart.sessionId !== null) return fail('pending_overlap');
        deps.log(`La base abrió la compra ${openedCart.checkoutId} con la otra pasarela`);
        return fail('provider');
      }
      if (openedCart.method === 'mercadopago') {
        const step = await mercadoPagoCartTurn(
          openedCart,
          user,
          mercadoPagoToken,
          deps,
          input.discardId === openedCart.checkoutId.toLowerCase(),
        );
        if (step === 'retry') continue;
        if (typeof step === 'string') return fail(step);
        const canReplace = step.voucher === true && (await replacesPending(input, user.id, deps));
        return reply(canReplace ? { ...step, canReplace: true } : step, 200);
      }
      const cart: StripeCart = { ...openedCart, method: openedCart.method };

      if (cart.sessionId === null) {
        const created = await createSession(cart, user, client, deps, input.wallet);
        if (created === 'retry') continue;
        return typeof created === 'string' ? fail(created) : reply(created, 200);
      }

      // La compra ya tiene sesión. Lo que Stripe dice de ella decide
      const session = await readSession(client, cart.sessionId);
      if (!session) {
        deps.log(`No se pudo leer la sesión de la compra ${cart.checkoutId}`);
        return fail('provider');
      }
      const close = async (status: 'expired' | 'canceled') => {
        const closed = await callRpc(deps, 'close_cart_for_session', {
          p_checkout: cart.checkoutId,
          p_session: cart.sessionId,
          p_status: status,
        });
        // false es que ya no estaba pendiente, porque su aviso llegó primero. La base decide otra vez al abrir
        return closed.ok;
      };
      if (session.status === 'complete') {
        if (
          cart.method === 'spei' &&
          input.method !== 'spei' &&
          session.paymentStatus !== 'paid' &&
          session.paymentIntent
        ) {
          if (await cancelIntent(client, session.paymentIntent)) {
            if (await close('canceled')) continue;
          } else {
            deps.log(`Stripe no canceló el cobro SPEI de la compra ${cart.checkoutId}`);
          }
        }
        return pending(cart);
      }
      if (session.status === 'open') {
        const isWallet = session.uiMode === 'elements';
        if (cart.method === input.method && input.wallet && isWallet && session.clientSecret) {
          return reply(
            { status: 'wallet', checkoutId: cart.checkoutId, clientSecret: session.clientSecret },
            200,
          );
        }
        if (cart.method === input.method && !input.wallet && !isWallet && session.url) {
          return reply({ status: 'open', checkoutId: cart.checkoutId, url: session.url }, 200);
        }
        if (!(await expireSession(client, cart.sessionId))) {
          deps.log(`Stripe no expiró la sesión de la compra ${cart.checkoutId}`);
          return fail('provider');
        }
        if (!(await close('canceled'))) return fail('provider');
        continue;
      }
      if (session.status === 'expired') {
        if (!(await close('expired'))) return fail('provider');
        continue;
      }
      deps.log(`La sesión de la compra ${cart.checkoutId} tiene un estado desconocido`);
      return fail('provider');
    }
    return fail('provider');
  } catch (error) {
    const kind = error instanceof Error ? error.name : typeof error;
    deps.log(`No se pudo crear la compra del carrito. ${kind}`);
    return fail('provider');
  }
}

/**
 * Si la base ya sabe reemplazar una compra en espera aunque cambien el carrito o el cupón (20270201000001). La misma compra
 * con su ficha no lo demuestra, porque la base de antes también la devuelve. Se pide otra vez con un total de un centavo,
 * que no es el de ninguna compra. La base contesta price_changed sin abrir nada, y solo la nueva agrega blocking. El
 * otro camino, pending_overlap con voucher, ya sale de blocking y no necesita esto
 */
async function replacesPending(
  input: CartRequest,
  userId: string,
  deps: CourseCheckoutDeps,
): Promise<boolean> {
  const opened = await callRpc(deps, 'open_course_checkout', {
    p_user: userId,
    p_products: input.productIds,
    p_method: input.method,
    p_coupon: input.couponCode,
    p_expected_cents: 1,
    ...(input.useCredits ? { p_use_credits: true } : {}),
  });
  if (!opened.ok) return false;
  const result = parseOpened(opened.data);
  return !result.ok && result.blocking !== null;
}

async function createSession(
  cart: StripeCart,
  user: AuthenticatedUser,
  client: StripeClient,
  deps: CourseCheckoutDeps,
  wallet: boolean,
): Promise<Json | CartError | 'retry'> {
  let context: CheckoutContext;
  try {
    context = await deps.checkoutContext(user.id);
  } catch {
    deps.log('No se pudo leer checkout_context antes de abrir la compra del carrito');
    return 'provider';
  }
  const known = context.customerId;
  let customerId = known ?? (await createStripeCustomer(client, user, deps, null));
  if (!customerId) return 'provider';
  const paramsFor = (customer: string) =>
    cartSessionParams({
      appUrl: deps.env.APP_URL ?? '',
      userId: user.id,
      customerId: customer,
      checkoutId: cart.checkoutId,
      method: cart.method,
      lines: cart.lines,
      couponCode: cart.couponCode,
      oxxoExpiresDays: context.oxxoExpiresDays,
      nowMs: deps.now(),
      wallet,
    });
  let created = await stripeCall(client, 'POST', '/v1/checkout/sessions', paramsFor(customerId));
  if (!created.ok && known && isMissingCustomer(created)) {
    customerId = await createStripeCustomer(client, user, deps, known);
    if (!customerId) return 'provider';
    created = await stripeCall(client, 'POST', '/v1/checkout/sessions', paramsFor(customerId));
  }
  if (!created.ok) {
    deps.log(`Stripe rechazó la compra ${cart.checkoutId}. ${stripeFailureLine(created)}`);
    return 'provider';
  }
  const sessionId = asString(created.body.id);
  const url = asString(created.body.url);
  // El secreto de la sesión de los botones es del navegador que lo pidió. Va en la respuesta y no se guarda
  const clientSecret = asString(created.body.client_secret);
  if (!sessionId || (wallet ? !clientSecret : !url)) {
    deps.log(`Stripe creó la sesión de la compra ${cart.checkoutId} sin id o sin dirección`);
    return 'provider';
  }
  // Stripe debe cobrar lo mismo que la base. Si no coincide la sesión se vence y no se ofrece
  const total = asNumber(created.body.amount_total);
  if (total !== null && total !== cart.amountCents) {
    await expireSession(client, sessionId).catch(() => false);
    deps.log(`La sesión de la compra ${cart.checkoutId} no cobra el total de la base. Se venció`);
    return 'provider';
  }
  const attached = await callRpc(deps, 'attach_cart_session', {
    p_checkout: cart.checkoutId,
    p_session: sessionId,
    p_expires_at: unixToIso(created.body.expires_at),
  });
  if (!attached.ok || attached.data !== true) {
    const expired = await expireSession(client, sessionId).catch(() => false);
    deps.log(
      `No se pudo ligar la sesión a la compra ${cart.checkoutId}. ${expired ? 'La sesión se venció' : 'No se pudo vencer'}`,
    );
    return attached.ok ? 'retry' : 'provider';
  }
  return wallet
    ? { status: 'wallet', checkoutId: cart.checkoutId, clientSecret }
    : { status: 'open', checkoutId: cart.checkoutId, url };
}

/**
 * Libera la compra o la orden suelta en espera que no deja abrir otra. Primero la pasarela y después la base, para que
 * nadie pueda pagar algo que Studiare ya dio por cerrado. freed si quedó cerrada, voucher si espera una ficha de OXXO o
 * una transferencia que el alumno no ha descartado, paid si hay un pago acreditado o en camino, y none si la pasarela o
 * la base fallaron (se puede volver a intentar)
 */
async function resolveBlocking(
  blocking: Blocking,
  discard: boolean,
  client: StripeClient,
  mercadoPagoToken: string,
  deps: CourseCheckoutDeps,
): Promise<'freed' | 'paid' | 'voucher' | 'none'> {
  const { checkoutId, orderId, sessionId } = blocking;
  const name = checkoutId === null ? `orden ${orderId ?? ''}` : `compra ${checkoutId}`;
  if (blocking.viaMercadoPago) {
    if (checkoutId === null || mercadoPagoToken === '') return 'none';
    return freeCartPreference(checkoutId, sessionId, mercadoPagoToken, deps, discard);
  }
  if (client.key === '') return 'none';
  const close = async (status: 'expired' | 'canceled') => {
    const closed =
      checkoutId === null
        ? await callRpc(deps, 'close_course_order_for_session', {
            p_order: orderId,
            p_session: sessionId,
            p_status: status,
          })
        : await callRpc(deps, 'close_cart_for_session', {
            p_checkout: checkoutId,
            p_session: sessionId,
            p_status: status,
          });
    if (!closed.ok) {
      deps.log(
        `No se pudo cerrar la ${name} que estorbaba. ${String(closed.status)} ${closed.code}`,
      );
      return 'none';
    }
    // false es que ya no estaba pendiente. La base decide otra vez en la siguiente vuelta
    return 'freed';
  };
  let session = await readSession(client, sessionId);
  if (session?.status === 'open') {
    if (await expireSession(client, sessionId)) return close('canceled');
    // No se dejó vencer. Puede que se haya pagado en ese momento
    session = await readSession(client, sessionId);
  }
  if (session?.status === 'expired') return close('expired');
  if (session?.status === 'complete') {
    if (session.paymentStatus === 'paid' || blocking.method === 'card') return 'paid';
    if (!discard) return 'voucher';
    if (session.paymentIntent && (await cancelIntent(client, session.paymentIntent))) {
      return close('canceled');
    }
    deps.log(`Stripe no canceló la ficha de la ${name}`);
    return 'paid';
  }
  deps.log(`Stripe no contestó o no venció la sesión de la ${name} que estorbaba`);
  return 'none';
}

/**
 * Libera la preferencia de Mercado Pago sin pagar del mismo carrito, para pagarlo con Stripe. La base la devuelve al
 * pedir el mismo carrito con mercadopago. Mismas respuestas que freeOpenCardSession
 */
async function freeOpenMercadoPago(
  input: CartRequest,
  userId: string,
  token: string,
  deps: CourseCheckoutDeps,
): Promise<'freed' | 'paid' | 'voucher' | 'none'> {
  const opened = await callRpc(deps, 'open_course_checkout', {
    p_user: userId,
    p_products: input.productIds,
    p_method: 'mercadopago',
    p_coupon: input.couponCode,
    p_expected_cents: input.expectedCents,
    ...(input.useCredits ? { p_use_credits: true } : {}),
  });
  if (!opened.ok) return 'none';
  const result = parseOpened(opened.data);
  if (!result.ok || result.cart.method !== 'mercadopago') return 'none';
  // Sin preferencia la base ya la cancela en el siguiente intento con tarjeta
  if (result.cart.sessionId === null) return 'freed';
  return freeCartPreference(result.cart.checkoutId, result.cart.sessionId, token, deps);
}

/**
 * Vence la sesión de tarjeta sin pagar del mismo carrito, para que el alumno pueda pagar con Mercado Pago. La base la
 * devuelve al pedir el mismo carrito con card. freed si quedó cerrada, paid si ya se pagó o espera un cobro, y
 * none si no había nada que liberar o algo falló (se contesta pending_overlap como antes)
 */
async function freeOpenCardSession(
  input: CartRequest,
  userId: string,
  client: StripeClient,
  deps: CourseCheckoutDeps,
): Promise<'freed' | 'paid' | 'none'> {
  if ((deps.env.STRIPE_SECRET_KEY ?? '') === '') return 'none';
  const opened = await callRpc(deps, 'open_course_checkout', {
    p_user: userId,
    p_products: input.productIds,
    p_method: 'card',
    p_coupon: input.couponCode,
    p_expected_cents: input.expectedCents,
    ...(input.useCredits ? { p_use_credits: true } : {}),
  });
  if (!opened.ok) return 'none';
  const result = parseOpened(opened.data);
  if (!result.ok || result.cart.method !== 'card') return 'none';
  const cart = result.cart;
  // Sin sesión la base ya la cancela en el siguiente intento con Mercado Pago
  if (cart.sessionId === null) return 'freed';
  const session = await readSession(client, cart.sessionId);
  if (!session) return 'none';
  if (session.status === 'complete') return 'paid';
  if (session.status === 'open' && !(await expireSession(client, cart.sessionId))) return 'none';
  const closed = await callRpc(deps, 'close_cart_for_session', {
    p_checkout: cart.checkoutId,
    p_session: cart.sessionId,
    p_status: session.status === 'open' ? 'canceled' : 'expired',
  });
  // false es que ya no estaba pendiente. La base decide otra vez al abrir
  return closed.ok ? 'freed' : 'none';
}

// ---------------------------------------------------------------------------------------------
// Avisos de Stripe

class RetryLater extends Error {}

const done = (line: string) => text(line, 200);

/** Llama a la base. 22023 (la compra o la orden no existe) devuelve null. Otro fallo lanza para reintentar */
async function applyRpc(
  deps: Pick<CourseWebhookDeps, 'log' | 'rpc'>,
  name: string,
  args: Json,
): Promise<{ data: unknown } | null> {
  const result = await callRpc(deps, name, args);
  if (result.ok) return { data: result.data };
  if (result.code === '22023') {
    deps.log(`${name} dijo que la compra o la orden no existe`);
    return null;
  }
  deps.log(`${name} falló ${String(result.status)} ${result.code}`);
  throw new RetryLater(name);
}

interface CartOfIntent {
  checkoutId: string;
  amountCents: number | null;
  /**
   * Lo que sigue cobrado, el total menos las hijas ya devueltas. Un reembolso o un contracargo que lo cubre todo
   * acaba con la compra, aunque sea menor que el total original. null si no se conoce algún monto
   */
  stillChargedCents: number | null;
  orders: { orderId: string; amountCents: number | null }[];
}

/**
 * La compra de un cobro. null si el cobro no es de una compra del carrito. Si la función todavía no existe en la
 * base (se publicó el webhook antes de la migración) también null, para no detener los avisos de lo demás
 */
async function cartOfIntent(
  deps: CourseWebhookDeps,
  intent: string | null,
): Promise<CartOfIntent | null> {
  if (!intent) return null;
  const result = await callRpc(deps, 'course_checkout_of_intent', { p_intent: intent });
  if (!result.ok) {
    if (result.code === 'PGRST202' || result.status === 404) {
      deps.log('course_checkout_of_intent no existe todavía en la base');
      return null;
    }
    deps.log(`course_checkout_of_intent falló ${String(result.status)} ${result.code}`);
    throw new RetryLater('course_checkout_of_intent');
  }
  const row = asRecord(result.data);
  if (!isUuid(row.checkout_id)) return null;
  const orders = (Array.isArray(row.orders) ? row.orders : [])
    .map((item) => asRecord(item))
    .filter((item) => isUuid(item.order_id))
    .map((item) => ({
      orderId: item.order_id as string,
      amountCents: asNumber(item.amount_cents),
      refunded: item.status === 'refunded',
    }));
  if (orders.length === 0) return null;
  const amountCents = asNumber(row.amount_cents);
  const open = orders.filter((order) => !order.refunded);
  const stillChargedCents =
    amountCents === null || open.some((order) => order.amountCents === null)
      ? null
      : open.reduce((sum, order) => sum + (order.amountCents ?? 0), 0);
  return {
    checkoutId: row.checkout_id,
    amountCents,
    stillChargedCents,
    orders: orders.map(({ orderId, amountCents: cents }) => ({ orderId, amountCents: cents })),
  };
}

/**
 * Un aviso de Stripe. null si no es de una compra del carrito, y entonces sigue a handleCourseEvent y lo demás.
 * Si es de una compra devuelve la respuesta para Stripe, 200 o 500
 */
export async function handleCartEvent(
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
      case 'charge.refunded':
        return await chargeRefunded(event, eventId, object, deps);
      case 'refund.created':
      case 'refund.updated':
      case 'refund.failed':
      case 'charge.refund.updated':
        return await refundEvent(event, eventId, object, deps);
      case 'charge.dispute.created':
      case 'charge.dispute.closed':
        return await disputeEvent(event, eventId, type, object, deps);
      default:
        return null;
    }
  } catch {
    deps.log(`Un aviso del carrito no se pudo aplicar (${type})`);
    return text('No se pudo aplicar', 500);
  }
}

/**
 * Liquida una compra del carrito con una sesión de Checkout que Stripe ya da por pagada. Es el único lugar que arma
 * los argumentos de settle_course_checkout para Stripe. Lo usan el aviso (handleCartEvent) y la consulta del admin de un
 * pago que se quedó pendiente (coursePaymentRecheck.ts), que solo cambian la hora del pago, el id del aviso y lo que se
 * guarda de él. Devuelve el status de la base, o Sin compra si no existe. Lanza si la base falla
 */
export async function settleCartSession(
  deps: Pick<CourseWebhookDeps, 'log' | 'rpc'>,
  session: Json,
  input: { checkoutId: string; paidAt: string; eventId: string; payload: Json },
): Promise<string> {
  const settled = await applyRpc(deps, 'settle_course_checkout', {
    p_checkout: input.checkoutId,
    p_paid_at: input.paidAt,
    p_payment_intent: idOf(session.payment_intent),
    p_amount_cents: asNumber(session.amount_total),
    p_currency: asString(session.currency),
    p_event_id: input.eventId,
    p_payload: input.payload,
  });
  const status = asString(asRecord(settled?.data).status) ?? 'Sin compra';
  if (status === 'amount_mismatch' || status === 'closed' || status === 'intent_conflict') {
    deps.log(
      `El pago de la compra ${input.checkoutId} quedó como incidente ${status}. Revísalo en Stripe`,
    );
  }
  return status;
}

async function sessionEvent(
  event: Json,
  eventId: string,
  type: string,
  object: Json,
  deps: CourseWebhookDeps,
): Promise<Response | null> {
  const metadata = asRecord(object.metadata);
  if (metadata.mode !== 'course_cart') return null;
  const sessionId = asString(object.id);
  const checkoutId = metadata.checkout_id;
  if (!isUuid(checkoutId) || !sessionId) {
    deps.log(`Aviso del carrito sin compra válida en ${type}`);
    return done('Ignorado');
  }
  if (type === 'checkout.session.async_payment_failed' || type === 'checkout.session.expired') {
    const closed = await applyRpc(deps, 'close_cart_for_session', {
      p_checkout: checkoutId,
      p_session: sessionId,
      p_status: type === 'checkout.session.expired' ? 'expired' : 'failed',
    });
    return done(closed?.data === true ? 'Cerrada' : 'Sin cambios');
  }
  const paid =
    type === 'checkout.session.async_payment_succeeded' || object.payment_status === 'paid';
  if (paid) {
    const status = await settleCartSession(deps, object, {
      checkoutId,
      paidAt: unixToIso(event.created) ?? new Date(deps.now()).toISOString(),
      eventId,
      payload: storedEvent(event),
    });
    return done(status);
  }
  // Completada sin pagar. La ficha de OXXO o los datos de SPEI ya salieron
  const created = asNumber(object.created);
  const days = Number(metadata.oxxo_days);
  const expiresAt =
    metadata.method === 'oxxo' && created !== null
      ? oxxoExpiresAt(created * 1000, Number.isInteger(days) && days > 0 ? days : 3)
      : null;
  await applyRpc(deps, 'attach_cart_session', {
    p_checkout: checkoutId,
    p_session: sessionId,
    p_expires_at: expiresAt,
  });
  // El correo es de cortesía. Si falla no se reintenta el aviso
  const mailed = await callRpc(deps, 'enqueue_cart_pending_email', { p_checkout: checkoutId });
  if (!mailed.ok && mailed.code !== '22023') {
    deps.log(`El correo de pago pendiente de la compra ${checkoutId} no se encoló`);
  }
  return done('Pendiente');
}

async function chargeRefunded(
  event: Json,
  eventId: string,
  charge: Json,
  deps: CourseWebhookDeps,
): Promise<Response | null> {
  const intent = idOf(charge.payment_intent);
  const cart = await cartOfIntent(deps, intent);
  if (!cart) {
    const metadata = asRecord(charge.metadata);
    if (metadata.mode !== 'course_cart') return null;
    // El reembolso total llegó antes de que se aplicara el aviso de pago, así que la compra aún no guarda su cobro
    // y no se encuentra por él. La compra viaja en la metadata del cobro, que Stripe copia del PaymentIntent al
    // crearlo. Se revierte ya, lo que deja sus órdenes devueltas, y el aviso de pago que llegue después no da acceso
    if (charge.refunded === true && isUuid(metadata.checkout_id)) {
      const early = await applyRpc(deps, 'reverse_course_checkout', {
        p_checkout: metadata.checkout_id,
        p_reason: 'refund',
        p_event_id: eventId,
        p_payload: storedEvent(event),
        p_payment_intent: intent,
      });
      if (early) {
        deps.log(`Reembolso total de la compra ${metadata.checkout_id} antes de su aviso de pago`);
        return done(asString(asRecord(early.data).status) ?? 'Sin compra');
      }
    }
    // Un cobro del carrito que la base no tiene (la cuenta se borró, o el pago nunca se liquidó). Si había
    // comisiones de ese cobro, el reembolso total las reversa
    if (charge.refunded === true && intent) {
      await applyRpc(deps, 'commission_reverse_by_intent', {
        p_intent: intent,
        p_reason: 'refund',
      });
    }
    deps.log('Reembolso de un cobro del carrito sin compra en la base');
    return done('Sin compra');
  }
  if (charge.refunded !== true) {
    // Uno parcial lo atienden los avisos refund.* con la orden en su metadata
    return done('Parcial');
  }
  const reversed = await applyRpc(deps, 'reverse_course_checkout', {
    p_checkout: cart.checkoutId,
    p_reason: 'refund',
    p_event_id: eventId,
    p_payload: storedEvent(event),
    p_payment_intent: intent,
  });
  return done(asString(asRecord(reversed?.data).status) ?? 'Sin compra');
}

async function refundEvent(
  event: Json,
  eventId: string,
  refund: Json,
  deps: CourseWebhookDeps,
): Promise<Response | null> {
  const intent = idOf(refund.payment_intent);
  const metadata = asRecord(refund.metadata);
  const fromCart = metadata.mode === 'course_cart' && isUuid(metadata.order_id);
  const cart = await cartOfIntent(deps, intent);
  if (!cart) {
    if (!fromCart) return null;
    deps.log(`Reembolso de la orden ${String(metadata.order_id)} sin compra en la base`);
    return done('Sin compra');
  }
  const status = asString(refund.status);
  const refundId = asString(refund.id) ?? 'desconocido';
  const amount = asNumber(refund.amount);
  const first = cart.orders[0];
  if (!first) return done('Sin compra');

  if (!fromCart) {
    // Un reembolso hecho a mano en el panel de Stripe, sin la orden. Si cubre todo lo que seguía cobrado lo atiende
    // charge.refunded. Si es parcial nadie sabe de qué curso, así que no cambia el acceso y queda para revisión
    if (
      status === 'succeeded' &&
      amount !== null &&
      cart.stillChargedCents !== null &&
      amount < cart.stillChargedCents
    ) {
      await applyRpc(deps, 'record_order_incident', {
        p_order: first.orderId,
        p_kind: 'partial_refund',
        p_detail: {
          event_id: eventId,
          refund_id: refundId,
          checkout_id: cart.checkoutId,
          refunded_cents: amount,
          amount_cents: cart.amountCents,
          still_charged_cents: cart.stillChargedCents,
        },
      });
      deps.log(`Reembolso parcial sin orden de la compra ${cart.checkoutId}. No cambia el acceso`);
      return done('Parcial');
    }
    return done('Ignorado');
  }

  const orderId = metadata.order_id as string;
  const child = cart.orders.find((order) => order.orderId === orderId);
  if (!child) {
    deps.log(`El reembolso ${refundId} nombra una orden que no es de la compra ${cart.checkoutId}`);
    return done('Ignorado');
  }
  if (status === 'failed' || status === 'canceled') {
    const reset = await applyRpc(deps, 'record_course_refund_failure', {
      p_order: orderId,
      p_refund: refundId,
      p_status: status,
      p_reason: asString(refund.failure_reason),
    });
    deps.log(`Reembolso ${refundId} de la orden ${orderId} quedó en ${status}`);
    return done(asString(asRecord(reset?.data).status) ?? 'Ignorado');
  }
  if (status !== 'succeeded') return done('Pendiente');
  if (amount !== null && child.amountCents !== null && amount < child.amountCents) {
    await applyRpc(deps, 'record_order_incident', {
      p_order: orderId,
      p_kind: 'partial_refund',
      p_detail: {
        event_id: eventId,
        refund_id: refundId,
        checkout_id: cart.checkoutId,
        refunded_cents: amount,
        amount_cents: child.amountCents,
      },
    });
    deps.log(`Reembolso parcial de la orden ${orderId}. No cambia el acceso`);
    return done('Parcial');
  }
  const reversed = await applyRpc(deps, 'reverse_course_order', {
    p_order: orderId,
    p_reason: 'refund',
    p_event_id: eventId,
    p_payload: storedEvent(event),
    p_payment_intent: intent,
  });
  return done(asString(asRecord(reversed?.data).status) ?? 'Sin orden');
}

async function disputeEvent(
  event: Json,
  eventId: string,
  type: string,
  dispute: Json,
  deps: CourseWebhookDeps,
): Promise<Response | null> {
  const intent = idOf(dispute.payment_intent);
  const status = asString(dispute.status);
  if (type === 'charge.dispute.closed') {
    if (
      status !== 'lost' &&
      status !== 'won' &&
      status !== 'warning_closed' &&
      status !== 'prevented'
    ) {
      return null;
    }
  }
  const cart = await cartOfIntent(deps, intent);
  if (!cart || !intent) return null;
  const disputeId = asString(dispute.id) ?? 'desconocida';
  const record = async (kind: string, detail: Json) => {
    // La bitácora de disputas es por orden. Cada hija queda marcada igual
    for (const order of cart.orders) {
      await applyRpc(deps, 'record_course_dispute', {
        p_order: order.orderId,
        p_dispute: disputeId,
        p_kind: kind,
        p_payment_intent: intent,
        p_detail: { ...detail, checkout_id: cart.checkoutId },
      });
    }
  };
  if (type === 'charge.dispute.created') {
    await record('opened', { reason: asString(dispute.reason), status });
    deps.log(
      `Contracargo abierto ${disputeId} de la compra ${cart.checkoutId}. No cambia el acceso todavía`,
    );
    return done('Registrado');
  }
  if (status !== 'lost') {
    await record(status === 'won' ? 'won' : 'closed', { status });
    return done(status === 'won' ? 'Ganado' : 'Cerrado');
  }
  const amount = asNumber(dispute.amount);
  const first = cart.orders[0];
  // Se compara con lo que sigue cobrado y no con el total original. Si ya se devolvió un curso y el alumno gana el
  // contracargo por el resto, la compra entera queda sin pagar y se revierte
  if (amount !== null && cart.stillChargedCents !== null && amount < cart.stillChargedCents) {
    await record('partial_lost', { status, amount });
    if (first) {
      await applyRpc(deps, 'record_order_incident', {
        p_order: first.orderId,
        p_kind: 'partial_chargeback',
        p_detail: {
          event_id: eventId,
          checkout_id: cart.checkoutId,
          disputed_cents: amount,
          amount_cents: cart.amountCents,
          still_charged_cents: cart.stillChargedCents,
        },
      });
    }
    deps.log(`Contracargo parcial perdido de la compra ${cart.checkoutId}. No cambia el acceso`);
    return done('Parcial');
  }
  await record('lost', { amount });
  const reversed = await applyRpc(deps, 'reverse_course_checkout', {
    p_checkout: cart.checkoutId,
    p_reason: 'chargeback',
    p_event_id: eventId,
    p_payload: storedEvent(event),
    p_payment_intent: intent,
  });
  return done(asString(asRecord(reversed?.data).status) ?? 'Sin compra');
}
