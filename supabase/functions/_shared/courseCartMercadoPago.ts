// Carrito de cursos cobrado con Mercado Pago (Checkout Pro). Dentro de Mercado Pago el alumno elige tarjeta, OXXO,
// SPEI o saldo. Sigue el contrato del carrito con Mercado Pago y no sabe de Deno, así se prueba con Vitest (D-096)
//   mercadoPagoCartTurn           una vuelta de create-cart-checkout (courseCart.ts) para una compra de Mercado Pago.
//                                 Crea la preferencia de una compra sin sesión o decide qué hacer con la que ya tiene
//   handleMercadoPagoCartPayment  el pago de una compra del carrito que llega a payment-webhook-mercadopago. El aviso
//                                 (mercadopago.ts) verifica la firma, lee el pago una vez y lo manda aquí
//
// Reglas que se cumplen aquí
//   - La compra la abre la base (open_course_checkout con method mercadopago y la bandera courseMercadoPago). Los
//     montos salen de la base. La preferencia lleva un renglón por curso con su monto ya descontado y la suma de los
//     renglones es el total de la base, antes de mandarla y en lo que contesta Mercado Pago
//   - La referencia externa es cart:<compra> y la metadata lleva checkout_id, user_id y mode course_cart. La compra
//     guarda el id de la preferencia como su sesión y el del pago como su cobro
//   - La preferencia acepta pagos 60 minutos. La ficha de OXXO o la transferencia vence en los días de checkout_context.
//     No lleva notification_url. Los avisos llegan por la dirección firmada que está en el panel de Mercado Pago
//   - Una preferencia que no quedó ligada a su compra se vence en Mercado Pago, como la sesión de Stripe, para que
//     nadie pague algo que la compra no conoce. Lo mismo si cobraría otro total o es de otra compra. Una preferencia
//     cuya dirección nadie recibió no estorba, así que no se usa llave de idempotencia (sus fechas cambian cada vez)
//   - Una compra con preferencia se decide por lo que dice Mercado Pago. Con un pago aprobado, autorizado o en
//     proceso contesta pago pendiente. Con la preferencia todavía abierta (más de 2 minutos) devuelve su dirección.
//     Vencida se cierra por su sesión y se abre otra
//   - En el aviso, el acceso lo da la base (settle_course_checkout) con el monto y la moneda que cobró Mercado Pago.
//     Cada cambio de estado de un pago se aplica una vez (evento <pago>:<estado>). Lo que se guarda va sin los datos
//     del pagador
//   - Compra inexistente (22023) contesta 200 para que no insista. Un fallo de la base contesta 500 y uno de Mercado
//     Pago 502, para que lo reintente. El registro lleva ids y estados, nunca llaves, correos ni nombres
import { isUuid, type AuthenticatedUser } from './billingTypes.ts';
import { cartResultUrl } from './courseCart.ts';
import { callRpc, type CourseCheckoutDeps, type CourseRpc } from './courseCheckout.ts';
import { asArray, asNumber, asRecord, asString, text, type Json } from './http.ts';
import {
  bearer,
  errorKind,
  getFromMercadoPago,
  idOf,
  isMercadoPagoCheckoutUrl,
  isoOf,
  MERCADOPAGO_API,
  mercadoPagoFailure,
  VOUCHER_TYPES,
  withoutPayerData,
} from './mercadopago.ts';

// Nada de lo que importa este archivo de mercadopago.ts o de courseCart.ts se usa al cargarlo, solo dentro de las
// funciones, porque esos dos módulos también lo importan a él

/** Cuánto acepta pagos la preferencia de una compra. Después Mercado Pago ya no deja empezar otro pago */
export const CART_PREFERENCE_MINUTES = 60;
/** Una preferencia a la que le queda menos que esto ya no se ofrece. Se cierra y se abre otra */
const PREFERENCE_MARGIN_MS = 2 * 60_000;
/** Los estados de un pago que todavía puede acreditarse o ya se acreditó */
const LIVE_PAYMENT = new Set(['approved', 'authorized', 'pending', 'in_process']);
/** El id de una preferencia de Checkout Pro. Dígitos, un guion y letras, números o guiones */
const PREFERENCE_ID = /^[0-9]{1,20}-[0-9A-Za-z-]{1,100}$/;
/** El id de un pago de Mercado Pago. Solo dígitos */
const PAYMENT_ID = /^[0-9]{1,30}$/;
/** México no cambia de horario desde 2022. Las fechas van con su zona, como en los ejemplos de Mercado Pago */
const MEXICO_OFFSET_MS = -6 * 60 * 60_000;

/** La referencia externa de la preferencia de una compra */
export const cartReference = (checkoutId: string) => `cart:${checkoutId}`;

/** Una fecha para Mercado Pago, en la hora de la Ciudad de México con su zona (2026-12-10T04:00:00.000-06:00) */
export function mercadoPagoDate(ms: number): string {
  return `${new Date(ms + MEXICO_OFFSET_MS).toISOString().slice(0, 23)}-06:00`;
}

/** La compra de un pago de Mercado Pago, por su referencia o por su metadata. null si no es de una compra */
export function cartCheckoutOfPayment(payment: unknown): string | null {
  const root = asRecord(payment);
  const reference = asString(root.external_reference);
  const id = reference?.startsWith('cart:') ? reference.slice(5) : null;
  if (isUuid(id)) return id;
  const metadata = asRecord(root.metadata);
  return metadata.mode === 'course_cart' && isUuid(metadata.checkout_id)
    ? metadata.checkout_id
    : null;
}

/** Si un pago es del carrito de cursos. Lo es aunque su compra no se lea, para que nunca llegue a apply_charge */
export function isCartPayment(payment: unknown): boolean {
  const root = asRecord(payment);
  return (
    (asString(root.external_reference)?.startsWith('cart:') ?? false) ||
    asRecord(root.metadata).mode === 'course_cart'
  );
}

// ---------------------------------------------------------------------------------------------
// La preferencia

export interface MercadoPagoCartLine {
  productId: string;
  title: string;
  /** Lo que cobra el renglón, ya con su parte del descuento, en centavos */
  amountCents: number;
}

/** Lo que create-cart-checkout sabe de una compra de Mercado Pago, como lo devolvió open_course_checkout */
export interface MercadoPagoCart {
  checkoutId: string;
  amountCents: number;
  /** El id de la preferencia ligada, o null si todavía no tiene */
  sessionId: string | null;
  lines: readonly MercadoPagoCartLine[];
}

export interface CartPreferenceInput {
  appUrl: string;
  userId: string;
  cart: MercadoPagoCart;
  oxxoExpiresDays: number;
  nowMs: number;
}

/**
 * La preferencia de una compra. Un renglón por curso en pesos con su monto ya descontado, la compra en la referencia
 * y en la metadata, el regreso a la app de la compra, 60 minutos para empezar el pago y los días de la ficha o la
 * transferencia. binary_mode false deja que OXXO y SPEI queden pendientes hasta pagarse
 */
export function cartPreferenceBody(input: CartPreferenceInput): Json {
  const { cart, nowMs } = input;
  return {
    items: cart.lines.map((line) => ({
      id: line.productId,
      title: line.title.slice(0, 250),
      quantity: 1,
      currency_id: 'MXN',
      unit_price: line.amountCents / 100,
    })),
    external_reference: cartReference(cart.checkoutId),
    metadata: { checkout_id: cart.checkoutId, user_id: input.userId, mode: 'course_cart' },
    back_urls: {
      success: cartResultUrl(input.appUrl, cart.checkoutId),
      pending: cartResultUrl(input.appUrl, cart.checkoutId),
      failure: cartResultUrl(input.appUrl, cart.checkoutId, 'cancelado'),
    },
    auto_return: 'approved',
    statement_descriptor: 'STUDIARE',
    expires: true,
    expiration_date_from: mercadoPagoDate(nowMs),
    expiration_date_to: mercadoPagoDate(nowMs + CART_PREFERENCE_MINUTES * 60_000),
    date_of_expiration: mercadoPagoDate(nowMs + input.oxxoExpiresDays * 24 * 60 * 60_000),
    binary_mode: false,
  };
}

/** Lo que cobran los renglones de una preferencia, en centavos. null si alguno no se lee o no es en pesos */
export function preferenceTotalCents(items: unknown): number | null {
  const list = asArray(items);
  if (list.length === 0) return null;
  let total = 0;
  for (const item of list) {
    const row = asRecord(item);
    const price = asNumber(row.unit_price);
    const quantity = asNumber(row.quantity);
    if (price === null || quantity === null || row.currency_id !== 'MXN') return null;
    total += Math.round(price * 100) * quantity;
  }
  return total;
}

/** Lo que contesta una vuelta. El cuerpo de la respuesta, el error, o retry para volver a abrir la compra */
export type MercadoPagoCartTurn = Json | 'provider' | 'retry';

/**
 * Una vuelta de create-cart-checkout para una compra de Mercado Pago. Sin preferencia la crea y la liga. Con
 * preferencia decide con lo que dice Mercado Pago. Nunca lanza
 */
export async function mercadoPagoCartTurn(
  cart: MercadoPagoCart,
  user: AuthenticatedUser,
  token: string,
  deps: CourseCheckoutDeps,
): Promise<MercadoPagoCartTurn> {
  try {
    return cart.sessionId === null
      ? await createCartPreference(cart, user, token, deps)
      : await decideCartPreference(cart, cart.sessionId, token, deps);
  } catch (error) {
    deps.log(`No se pudo abrir la compra ${cart.checkoutId} con Mercado Pago. ${errorKind(error)}`);
    return 'provider';
  }
}

const pendingPayment = (checkoutId: string): Json => ({
  status: 'pending_payment',
  checkoutId,
  method: 'mercadopago',
});

/**
 * Libera la preferencia sin pagar de una compra de Mercado Pago, para que el alumno pueda pagar la misma compra con
 * Apple Pay o Google Pay (Stripe). freed si se venció y se cerró, paid si ya hay un pago vivo (aprobado o en espera),
 * none si algo falló. Nunca lanza
 */
export async function freeCartPreference(
  checkoutId: string,
  preferenceId: string,
  token: string,
  deps: CourseCheckoutDeps,
): Promise<'freed' | 'paid' | 'none'> {
  if (!PREFERENCE_ID.test(preferenceId)) return 'none';
  try {
    const payments = await paymentsOfCart(checkoutId, token, deps.fetch);
    if (payments.some((payment) => LIVE_PAYMENT.has(asString(payment.status) ?? ''))) return 'paid';
  } catch (error) {
    deps.log(`Mercado Pago no contestó los pagos de la compra ${checkoutId}. ${errorKind(error)}`);
    return 'none';
  }
  if (!(await expirePreference(preferenceId, token, deps))) {
    deps.log(`Mercado Pago no venció la preferencia de la compra ${checkoutId}`);
    return 'none';
  }
  const closed = await callRpc(deps, 'close_cart_for_session', {
    p_checkout: checkoutId,
    p_session: preferenceId,
    p_status: 'canceled',
  });
  return closed.ok && closed.data === true ? 'freed' : 'none';
}

/** Vence una preferencia para que nadie empiece un pago en ella. true si Mercado Pago lo aceptó. Nunca lanza */
async function expirePreference(
  preferenceId: string,
  token: string,
  deps: Pick<CourseCheckoutDeps, 'fetch' | 'now'>,
): Promise<boolean> {
  try {
    const reply = await deps.fetch(`${MERCADOPAGO_API}/checkout/preferences/${preferenceId}`, {
      method: 'PUT',
      headers: { ...bearer(token), 'content-type': 'application/json' },
      body: JSON.stringify({ expires: true, expiration_date_to: mercadoPagoDate(deps.now()) }),
    });
    return reply.ok;
  } catch {
    return false;
  }
}

async function createCartPreference(
  cart: MercadoPagoCart,
  user: AuthenticatedUser,
  token: string,
  deps: CourseCheckoutDeps,
): Promise<MercadoPagoCartTurn> {
  let oxxoExpiresDays: number;
  try {
    oxxoExpiresDays = (await deps.checkoutContext(user.id)).oxxoExpiresDays;
  } catch {
    deps.log(
      'No se pudo leer checkout_context antes de abrir la compra del carrito con Mercado Pago',
    );
    return 'provider';
  }
  const nowMs = deps.now();
  const body = cartPreferenceBody({
    appUrl: deps.env.APP_URL ?? '',
    userId: user.id,
    cart,
    oxxoExpiresDays,
    nowMs,
  });
  if (preferenceTotalCents(body.items) !== cart.amountCents) {
    deps.log(`Los renglones de la compra ${cart.checkoutId} no suman el total de la base`);
    return 'provider';
  }
  const reply = await deps.fetch(`${MERCADOPAGO_API}/checkout/preferences`, {
    method: 'POST',
    headers: { ...bearer(token), 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!reply.ok) {
    deps.log(
      `Mercado Pago rechazó la preferencia de la compra ${cart.checkoutId}. ${await mercadoPagoFailure(reply)}`,
    );
    return 'provider';
  }
  const created = asRecord(await reply.json());
  const preferenceId = asString(created.id);
  // En modo prueba Mercado Pago puede devolver solo la dirección de sandbox
  const url = asString(created.init_point) ?? asString(created.sandbox_init_point);
  if (
    preferenceId === null ||
    !PREFERENCE_ID.test(preferenceId) ||
    url === null ||
    !isMercadoPagoCheckoutUrl(url)
  ) {
    deps.log(
      `Mercado Pago creó la preferencia de la compra ${cart.checkoutId} sin id o sin dirección`,
    );
    return 'provider';
  }
  // Mercado Pago debe cobrar lo mismo que la base y para esta compra. Si no, la preferencia se vence y no se ofrece
  const charged =
    created.items === undefined ? cart.amountCents : preferenceTotalCents(created.items);
  const reference = asString(created.external_reference);
  if (
    charged !== cart.amountCents ||
    (reference !== null && reference !== cartReference(cart.checkoutId))
  ) {
    const expired = await expirePreference(preferenceId, token, deps);
    deps.log(
      `La preferencia de la compra ${cart.checkoutId} no cobra el total de la base o es de otra compra. ${expired ? 'Se venció' : 'No se pudo vencer'}`,
    );
    return 'provider';
  }
  const until = Date.parse(asString(created.expiration_date_to) ?? '');
  const expiresMs = Number.isNaN(until) ? nowMs + CART_PREFERENCE_MINUTES * 60_000 : until;
  const attached = await callRpc(deps, 'attach_cart_session', {
    p_checkout: cart.checkoutId,
    p_session: preferenceId,
    p_expires_at: new Date(expiresMs).toISOString(),
  });
  if (!attached.ok || attached.data !== true) {
    // La preferencia nueva no quedó ligada (la base falló, o la compra ya no la acepta porque se cerró u otra petición
    // ligó otra). Se vence en Mercado Pago para que nadie pague una preferencia que la compra no conoce
    const expired = await expirePreference(preferenceId, token, deps);
    deps.log(
      `No se pudo ligar la preferencia a la compra ${cart.checkoutId}. ${expired ? 'La preferencia se venció' : 'No se pudo vencer'}`,
    );
    return attached.ok ? 'retry' : 'provider';
  }
  return { status: 'open', checkoutId: cart.checkoutId, url };
}

/**
 * Los pagos de una compra, del más nuevo al más viejo. Solo los que de verdad son de esa compra, por si la búsqueda
 * devolviera otros. Lanza si Mercado Pago no contesta
 */
async function paymentsOfCart(
  checkoutId: string,
  token: string,
  fetchImpl: typeof fetch,
): Promise<Json[]> {
  const query = new URLSearchParams({
    external_reference: cartReference(checkoutId),
    sort: 'date_created',
    criteria: 'desc',
  });
  const found = await getFromMercadoPago(
    `/v1/payments/search?${query.toString()}`,
    token,
    fetchImpl,
  );
  return asArray(found.results)
    .map((item) => asRecord(item))
    .filter((item) => cartCheckoutOfPayment(item) === checkoutId);
}

async function decideCartPreference(
  cart: MercadoPagoCart,
  preferenceId: string,
  token: string,
  deps: CourseCheckoutDeps,
): Promise<MercadoPagoCartTurn> {
  if (!PREFERENCE_ID.test(preferenceId)) {
    deps.log(`La compra ${cart.checkoutId} tiene una sesión que no es de Mercado Pago`);
    return 'provider';
  }
  let payments: Json[];
  try {
    payments = await paymentsOfCart(cart.checkoutId, token, deps.fetch);
  } catch (error) {
    deps.log(
      `Mercado Pago no contestó los pagos de la compra ${cart.checkoutId}. ${errorKind(error)}`,
    );
    return 'provider';
  }
  // Un pago aprobado cuyo aviso no ha llegado, o una ficha de OXXO o una transferencia por pagar. No se cierra
  if (payments.some((payment) => LIVE_PAYMENT.has(asString(payment.status) ?? ''))) {
    return pendingPayment(cart.checkoutId);
  }
  let preference: Json;
  try {
    preference = await getFromMercadoPago(
      `/checkout/preferences/${preferenceId}`,
      token,
      deps.fetch,
    );
  } catch (error) {
    deps.log(
      `Mercado Pago no contestó la preferencia de la compra ${cart.checkoutId}. ${errorKind(error)}`,
    );
    return 'provider';
  }
  const until = Date.parse(asString(preference.expiration_date_to) ?? '');
  const open =
    preference.expires === false ||
    (!Number.isNaN(until) && until - deps.now() > PREFERENCE_MARGIN_MS);
  if (open) {
    const url = asString(preference.init_point) ?? asString(preference.sandbox_init_point);
    if (url !== null && isMercadoPagoCheckoutUrl(url)) {
      return { status: 'open', checkoutId: cart.checkoutId, url };
    }
    deps.log(
      `La preferencia de la compra ${cart.checkoutId} no tiene una dirección de pago válida`,
    );
    return 'provider';
  }
  // Vencida o a punto de vencer, y sin pagos vivos. Se cierra por su sesión y se abre otra
  const closed = await callRpc(deps, 'close_cart_for_session', {
    p_checkout: cart.checkoutId,
    p_session: preferenceId,
    p_status: 'expired',
  });
  if (!closed.ok) {
    deps.log(`close_cart_for_session falló ${String(closed.status)} ${closed.code}`);
    return 'provider';
  }
  return closed.data === true ? 'retry' : pendingPayment(cart.checkoutId);
}

// ---------------------------------------------------------------------------------------------
// El aviso de un pago

export interface MercadoPagoCartWebhookDeps {
  fetch: typeof fetch;
  now: () => number;
  log: (line: string) => void;
  /** Funciones de la base con la llave de servicio */
  rpc: CourseRpc;
  /** MERCADOPAGO_ACCESS_TOKEN, para buscar los demás pagos de la compra */
  token: string;
}

/** Un fallo de la base que Mercado Pago debe reintentar */
class RetryLater extends Error {}

const done = (line: string) => text(line, 200);

/** Llama a la base. 22023 (la compra no existe o no es de Mercado Pago) devuelve null. Otro fallo lanza */
async function applyRpc(
  deps: MercadoPagoCartWebhookDeps,
  name: string,
  args: Json,
): Promise<{ data: unknown } | null> {
  const result = await callRpc(deps, name, args);
  if (result.ok) return { data: result.data };
  if (result.code === '22023') {
    deps.log(`${name} dijo que la compra no existe o no es de Mercado Pago`);
    return null;
  }
  deps.log(`${name} falló ${String(result.status)} ${result.code}`);
  throw new RetryLater(name);
}

/** Los pesos de Mercado Pago en centavos. null si no llegó el monto */
function centsOf(amount: unknown): number | null {
  const value = asNumber(amount);
  return value === null ? null : Math.round(value * 100);
}

/**
 * El pago de una compra del carrito, leído de GET /v1/payments/{id}. approved liquida la compra, pending o
 * in_process con ficha o transferencia alarga su vencimiento, rejected no cambia nada (el alumno puede reintentar en
 * la misma preferencia), cancelled la cierra si ningún otro pago de la compra sigue vivo, refunded y charged_back la
 * revierten. Devuelve la respuesta para Mercado Pago, 200, 500 o 502
 */
export async function handleMercadoPagoCartPayment(
  payment: Json,
  deps: MercadoPagoCartWebhookDeps,
): Promise<Response> {
  const checkoutId = cartCheckoutOfPayment(payment);
  const paymentId = idOf(payment.id);
  const status = asString(payment.status);
  if (checkoutId === null || paymentId === null || !PAYMENT_ID.test(paymentId) || status === null) {
    deps.log('Llegó un pago del carrito de Mercado Pago sin compra, id o estado válidos');
    return done('Ignorado');
  }
  const eventId = `${paymentId}:${status}`;
  try {
    switch (status) {
      case 'approved': {
        const settled = await applyRpc(deps, 'settle_course_checkout', {
          p_checkout: checkoutId,
          p_paid_at:
            isoOf(payment.date_approved) ??
            isoOf(payment.date_created) ??
            new Date(deps.now()).toISOString(),
          p_payment_intent: paymentId,
          p_amount_cents: centsOf(payment.transaction_amount),
          p_currency: asString(payment.currency_id)?.toLowerCase() ?? null,
          p_event_id: eventId,
          p_payload: withoutPayerData(payment),
        });
        const result = asString(asRecord(settled?.data).status) ?? 'Sin compra';
        if (result === 'amount_mismatch' || result === 'closed' || result === 'intent_conflict') {
          deps.log(
            `El pago ${paymentId} de la compra ${checkoutId} quedó como incidente ${result}. Revísalo en Mercado Pago`,
          );
        }
        return done(result);
      }
      case 'pending':
      case 'in_process': {
        // Solo una ficha de OXXO o una transferencia. Una tarjeta en revisión no cambia nada
        if (!VOUCHER_TYPES.has(asString(payment.payment_type_id) ?? '')) return done('Sin cambios');
        const noted = await applyRpc(deps, 'note_mercadopago_cart_pending', {
          p_checkout: checkoutId,
          p_expires_at: isoOf(payment.date_of_expiration),
        });
        if (noted === null) return done('Sin compra');
        return done(noted.data === true ? 'Pendiente' : 'Sin cambios');
      }
      case 'cancelled': {
        // Una ficha que venció o un pago que se canceló. La compra se cierra solo si ningún otro pago sigue vivo. Este
        // mismo pago no cuenta, por si la búsqueda todavía lo muestra con su estado anterior
        let others: Json[];
        try {
          others = await paymentsOfCart(checkoutId, deps.token, deps.fetch);
        } catch (error) {
          deps.log(
            `Mercado Pago no contestó los pagos de la compra ${checkoutId}. ${errorKind(error)}`,
          );
          return text('No se pudo consultar Mercado Pago', 502);
        }
        const live = others.some(
          (other) => idOf(other.id) !== paymentId && LIVE_PAYMENT.has(asString(other.status) ?? ''),
        );
        if (live) return done('Sin cambios');
        const closed = await applyRpc(deps, 'close_mercadopago_cart', {
          p_checkout: checkoutId,
          p_status: 'expired',
        });
        if (closed === null) return done('Sin compra');
        return done(closed.data === true ? 'Cerrada' : 'Sin cambios');
      }
      case 'refunded':
      case 'charged_back': {
        // Mercado Pago pone refunded solo cuando se devolvió todo. Uno parcial deja el pago en approved y repite un
        // aviso ya aplicado. Un pago que no es el de la compra solo deja un incidente en la base
        const reversed = await applyRpc(deps, 'reverse_course_checkout', {
          p_checkout: checkoutId,
          p_reason: status === 'refunded' ? 'refund' : 'chargeback',
          p_event_id: eventId,
          p_payload: withoutPayerData(payment),
          p_payment_intent: paymentId,
        });
        return done(asString(asRecord(reversed?.data).status) ?? 'Sin compra');
      }
      default:
        // rejected y los demás estados no cambian la compra
        return done('Sin cambios');
    }
  } catch {
    deps.log(`El pago ${paymentId} de la compra ${checkoutId} no se pudo aplicar (${status})`);
    return text('No se pudo aplicar', 500);
  }
}
