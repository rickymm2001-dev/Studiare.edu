// Carrito de cursos cobrado con Mercado Pago (Checkout Pro con la API de Orders, 17 de diciembre de 2026). Dentro de
// Mercado Pago el alumno elige tarjeta, OXXO, SPEI, pago en tiendas o en bancos, o saldo. Sigue el contrato del
// carrito con Mercado Pago y no sabe de Deno, así se prueba con Vitest (D-096)
//   mercadoPagoCartTurn           una vuelta de create-cart-checkout (courseCart.ts) para una compra de Mercado Pago.
//                                 Crea la order de una compra sin sesión o decide qué hacer con la que ya tiene
//   handleMercadoPagoCartOrder    el aviso de una order del carrito (tema order) que llega a payment-webhook-mercadopago.
//                                 El aviso (mercadopago.ts) verifica la firma, lee la order una vez y la manda aquí
//   handleMercadoPagoCartPayment  el pago de una preferencia de antes (tema payment). Solo para las compras que se
//                                 abrieron con Preferences antes del cambio. Las de Orders no traen metadata y se ignoran
//
// Reglas que se cumplen aquí
//   - La compra la abre la base (open_course_checkout con method mercadopago y la bandera courseMercadoPago). Los
//     montos salen de la base. La order lleva un renglón por curso con su monto ya descontado y la suma de los
//     renglones es el total de la base, antes de mandarla y en lo que contesta Mercado Pago
//   - La referencia externa es cart_<compra>, porque Orders solo acepta letras, números, guiones y guiones bajos (22 de
//     diciembre de 2026). Al leer también se acepta cart:<compra>, la de las preferencias de antes. Orders no tiene
//     metadata. La compra guarda el id de la order (ORD...) como su sesión y también como su cobro, así liquidar y
//     revertir usan el mismo id
//   - El correo del alumno viaja a Mercado Pago en payer.email, que Orders exige. Nunca va al registro ni se guarda
//   - La order vive los días de la ficha de checkout_context, porque al vencer cancela los pagos pendientes. La compra
//     solo ofrece su dirección 60 minutos. Después, si la order sigue sin pago, se cancela en Mercado Pago y la compra
//     se cierra y se abre otra
//   - Una order que no quedó ligada a su compra se cancela en Mercado Pago, para que nadie pague algo que la compra no
//     conoce. Lo mismo si cobraría otro total o es de otra compra
//   - En el aviso, el acceso lo da la base (settle_course_checkout) con el monto y la moneda que cobró Mercado Pago.
//     Cada estado de una order se aplica una vez (evento <order>:<estado>). Lo que se guarda va sin los datos del
//     pagador
//   - Compra inexistente (22023) contesta 200 para que no insista. Un fallo de la base contesta 500 y uno de Mercado
//     Pago 502, para que lo reintente. El registro lleva ids y estados, nunca llaves, correos ni nombres
//   - Los campos salen del SDK oficial (npm mercadopago 3.7.0, clients/order) y de la documentación de Checkout Pro con
//     Orders y de estados de order, consultados el 17 de diciembre de 2026. Falta confirmarlos con una compra real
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
  mercadoPagoOrderFailure,
  VOUCHER_TYPES,
  withoutPayerData,
} from './mercadopago.ts';

// Nada de lo que importa este archivo de mercadopago.ts o de courseCart.ts se usa al cargarlo, solo dentro de las
// funciones, porque esos dos módulos también lo importan a él

/** Cuánto ofrece la compra la dirección de su order. Después, sin pago, la order se cancela y se abre otra */
export const CART_ORDER_MINUTES = 60;
/** Una order a la que le queda menos que esto de esos 60 minutos ya no se ofrece */
const ORDER_MARGIN_MS = 2 * 60_000;
/** Los estados de un pago de Preferences que todavía puede acreditarse o ya se acreditó */
const LIVE_PAYMENT = new Set(['approved', 'authorized', 'pending', 'in_process']);
/** Los estados de una order con un pago acreditado o en camino. La compra no se cierra ni se cancela */
const LIVE_ORDER = new Set([
  'processed',
  'processing',
  'action_required',
  'in_review',
  'charged_back',
]);
/**
 * Los estados de una order que ya no cobra nada. failed es una tarjeta rechazada. La documentación de Mercado Pago no
 * dice si el alumno puede volver a intentar en esa misma order, así que se pide su cancelación antes de cerrar la compra
 */
const DEAD_ORDER = new Set(['canceled', 'cancelled', 'expired', 'failed', 'refunded']);
/** El id de una order de Mercado Pago. ORD y letras o números */
export const ORDER_ID = /^ORD[0-9A-Za-z]{4,60}$/;
/** El id de una preferencia de Checkout Pro de antes del cambio. Dígitos, un guion y letras, números o guiones */
const PREFERENCE_ID = /^[0-9]{1,20}-[0-9A-Za-z-]{1,100}$/;
/** El id de un pago de Mercado Pago. Solo dígitos */
const PAYMENT_ID = /^[0-9]{1,30}$/;

/** El prefijo de la referencia de una compra. Orders no acepta los dos puntos */
const REFERENCE_PREFIX = 'cart_';
/** El de las preferencias de antes del cambio. Solo se lee y se busca, ya no se manda */
const LEGACY_REFERENCE_PREFIX = 'cart:';
/** Lo que Orders acepta en external_reference. Hasta 64 letras, números, guiones y guiones bajos */
const ORDER_REFERENCE = /^[0-9A-Za-z_-]{1,64}$/;
/** Lo mínimo de un correo. Mercado Pago acepta hasta 128 caracteres */
const PAYER_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PAYER_EMAIL_MAX = 128;

/** La referencia externa de la order de una compra */
export const cartReference = (checkoutId: string) => `${REFERENCE_PREFIX}${checkoutId}`;

/** Lo que sigue al prefijo de una referencia del carrito, la de ahora o la de antes. null si no es del carrito */
function cartReferenceId(resource: unknown): string | null {
  const reference = asString(asRecord(resource).external_reference);
  const prefix = [REFERENCE_PREFIX, LEGACY_REFERENCE_PREFIX].find((item) =>
    reference?.startsWith(item),
  );
  return reference === null || prefix === undefined ? null : reference.slice(prefix.length);
}

/** La compra de una order o de un pago por su referencia. null si no es de una compra */
function checkoutOfReference(resource: unknown): string | null {
  const id = cartReferenceId(resource);
  return isUuid(id) ? id : null;
}

/** La compra de una order de Mercado Pago. null si no es de una compra */
export const cartCheckoutOfOrder = (order: unknown): string | null => checkoutOfReference(order);

/** La compra de un pago de Mercado Pago, por su referencia o por su metadata. null si no es de una compra */
export function cartCheckoutOfPayment(payment: unknown): string | null {
  const id = checkoutOfReference(payment);
  if (id !== null) return id;
  const metadata = asRecord(asRecord(payment).metadata);
  return metadata.mode === 'course_cart' && isUuid(metadata.checkout_id)
    ? metadata.checkout_id
    : null;
}

/** Si un pago es del carrito de cursos. Lo es aunque su compra no se lea, para que nunca llegue a apply_charge */
export function isCartPayment(payment: unknown): boolean {
  const root = asRecord(payment);
  return cartReferenceId(root) !== null || asRecord(root.metadata).mode === 'course_cart';
}

/**
 * Si un pago del carrito es de una preferencia de antes del cambio. Esas llevan la metadata del carrito. Los pagos de
 * una order no la traen y su aviso llega por el tema order, así que el tema payment los ignora para no liquidar dos
 * veces
 */
export const isLegacyCartPayment = (payment: unknown): boolean =>
  asRecord(asRecord(payment).metadata).mode === 'course_cart';

/** Pesos con dos decimales en texto, como los pide Orders. 9050 centavos son "90.50" */
export const pesos = (cents: number): string => (cents / 100).toFixed(2);

/** Pesos de Mercado Pago, en número o en texto, a centavos. null si no se leen */
function centsOf(amount: unknown): number | null {
  const value =
    typeof amount === 'string' && /^[0-9]+(\.[0-9]{1,2})?$/.test(amount.trim())
      ? Number(amount)
      : asNumber(amount);
  return value === null ? null : Math.round(value * 100);
}

// ---------------------------------------------------------------------------------------------
// La order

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
  /** El id de la order ligada (o de una preferencia de antes), o null si todavía no tiene */
  sessionId: string | null;
  lines: readonly MercadoPagoCartLine[];
}

export interface CartOrderInput {
  appUrl: string;
  cart: MercadoPagoCart;
  oxxoExpiresDays: number;
  /** El correo de quien compra. Orders lo exige en todas las orders de Checkout Pro */
  payerEmail: string;
}

/** El código de un renglón. El id del producto sin guiones, recortado porque Orders acepta hasta 30 caracteres */
const itemCode = (productId: string): string => productId.replaceAll('-', '').slice(0, 30);

/**
 * La order de una compra. Checkout Pro (type online, processing_mode manual), un renglón por curso en pesos con su
 * monto ya descontado, el total, la compra en la referencia, el correo de quien paga, el regreso a la app de la
 * compra y los días de la ficha o la transferencia como vigencia de la order
 */
export function cartOrderBody(input: CartOrderInput): Json {
  const { cart } = input;
  const days = Math.min(30, Math.max(1, Math.floor(input.oxxoExpiresDays)));
  return {
    type: 'online',
    processing_mode: 'manual',
    total_amount: pesos(cart.amountCents),
    external_reference: cartReference(cart.checkoutId),
    description: 'Studiare',
    expiration_time: `P${String(days)}D`,
    payer: { email: input.payerEmail },
    items: cart.lines.map((line) => ({
      external_code: itemCode(line.productId),
      title: line.title.slice(0, 250),
      unit_price: pesos(line.amountCents),
      quantity: 1,
    })),
    config: {
      statement_descriptor: 'STUDIARE',
      online: {
        success_url: cartResultUrl(input.appUrl, cart.checkoutId),
        pending_url: cartResultUrl(input.appUrl, cart.checkoutId),
        failure_url: cartResultUrl(input.appUrl, cart.checkoutId, 'cancelado'),
        auto_return: 'approved',
      },
    },
  };
}

/** Lo que cobran los renglones de una order, en centavos. null si alguno no se lee */
export function orderItemsCents(items: unknown): number | null {
  const list = asArray(items);
  if (list.length === 0) return null;
  let total = 0;
  for (const item of list) {
    const row = asRecord(item);
    const price = centsOf(row.unit_price);
    const quantity = asNumber(row.quantity);
    if (price === null || quantity === null) return null;
    total += price * quantity;
  }
  return total;
}

/** Lo que contesta una vuelta. El cuerpo de la respuesta, el error, o retry para volver a abrir la compra */
export type MercadoPagoCartTurn = Json | 'provider' | 'retry';

/**
 * Una vuelta de create-cart-checkout para una compra de Mercado Pago. Sin order la crea y la liga. Con order decide
 * con lo que dice Mercado Pago. Nunca lanza
 */
export async function mercadoPagoCartTurn(
  cart: MercadoPagoCart,
  user: AuthenticatedUser,
  token: string,
  deps: CourseCheckoutDeps,
  /** El alumno dijo que ya no va a pagar la ficha de esta misma compra */
  discard = false,
): Promise<MercadoPagoCartTurn> {
  try {
    if (cart.sessionId === null) return await createCartOrder(cart, user, token, deps);
    if (ORDER_ID.test(cart.sessionId)) {
      return await decideCartOrder(cart, cart.sessionId, token, deps, discard);
    }
    return await closeLegacyCart(cart, deps);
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
 * Cancela una order sin pago para que nadie empiece a pagarla. true si ya nadie puede pagarla. Nunca lanza. Mercado Pago
 * solo cancela las que están en created o en action_required, así que una fallida cuenta como terminada cuando él mismo
 * rechaza cancelarla y sigue fallida. Si no pudo atender la petición (429 o 5xx) no se da por terminada
 */
async function cancelOrder(
  orderId: string,
  token: string,
  deps: Pick<CourseCheckoutDeps, 'fetch' | 'now'>,
): Promise<boolean> {
  try {
    const reply = await deps.fetch(`${MERCADOPAGO_API}/v1/orders/${orderId}/cancel`, {
      method: 'POST',
      headers: {
        ...bearer(token),
        // Una por intento. Con una fija, Mercado Pago podría repetir el rechazo de un intento anterior
        'x-idempotency-key': `cancel-${orderId}-${String(deps.now())}`,
      },
    });
    if (reply.ok) return true;
    // Ya estaba cancelada, vencida o fallida, o se pagó en ese momento
    const order = await getFromMercadoPago(`/v1/orders/${orderId}`, token, deps.fetch);
    const status = asString(order.status) ?? '';
    if (status === 'failed') return reply.status < 500 && reply.status !== 429;
    return DEAD_ORDER.has(status);
  } catch {
    return false;
  }
}

/**
 * Una compra con una preferencia de antes del cambio a Orders. Con la cuenta nueva ya no se puede leer, así que se
 * cierra por su sesión y se abre otra
 */
async function closeLegacyCart(
  cart: MercadoPagoCart,
  deps: CourseCheckoutDeps,
): Promise<MercadoPagoCartTurn> {
  if (cart.sessionId === null || !PREFERENCE_ID.test(cart.sessionId)) {
    deps.log(`La compra ${cart.checkoutId} tiene una sesión que no es de Mercado Pago`);
    return 'provider';
  }
  const closed = await callRpc(deps, 'close_cart_for_session', {
    p_checkout: cart.checkoutId,
    p_session: cart.sessionId,
    p_status: 'expired',
  });
  if (!closed.ok) {
    deps.log(`close_cart_for_session falló ${String(closed.status)} ${closed.code}`);
    return 'provider';
  }
  // false es que ya no estaba pendiente. La base decide otra vez al abrir
  return 'retry';
}

/**
 * Libera la order sin pagar de una compra de Mercado Pago, para que el alumno pueda abrir otra. Primero se cancela en
 * Mercado Pago y después se cierra en la base. freed si quedó cerrada, voucher si espera una ficha de OXXO o una
 * transferencia y el alumno no la ha descartado (discard), paid si hay un pago acreditado o en camino, y none si algo
 * falló. Nunca lanza
 */
export async function freeCartPreference(
  checkoutId: string,
  sessionId: string,
  token: string,
  deps: CourseCheckoutDeps,
  discard = false,
): Promise<'freed' | 'paid' | 'voucher' | 'none'> {
  if (ORDER_ID.test(sessionId)) {
    const read = async () => {
      try {
        return await getFromMercadoPago(`/v1/orders/${sessionId}`, token, deps.fetch);
      } catch (error) {
        deps.log(
          `Mercado Pago no contestó la order de la compra ${checkoutId}. ${errorKind(error)}`,
        );
        return null;
      }
    };
    const order = await read();
    if (order === null) return 'none';
    const status = asString(order.status) ?? '';
    const voucher = status === 'action_required' && waitsForVoucher(order);
    if (voucher && !discard) return 'voucher';
    if (LIVE_ORDER.has(status) && !voucher) return 'paid';
    const mustCancel = !DEAD_ORDER.has(status) || status === 'failed';
    if (mustCancel && !(await cancelOrder(sessionId, token, deps))) {
      // No se dejó cancelar. Si entró un pago mientras tanto la compra ya no se toca
      const again = await read();
      if (again !== null && LIVE_ORDER.has(asString(again.status) ?? '')) return 'paid';
      deps.log(`Mercado Pago no canceló la order de la compra ${checkoutId}`);
      return 'none';
    }
  } else if (!PREFERENCE_ID.test(sessionId)) {
    return 'none';
  }
  const closed = await callRpc(deps, 'close_cart_for_session', {
    p_checkout: checkoutId,
    p_session: sessionId,
    p_status: 'canceled',
  });
  if (!closed.ok) {
    deps.log(`close_cart_for_session falló ${String(closed.status)} ${closed.code}`);
    return 'none';
  }
  // false es que ya no estaba pendiente (la cerró el aviso de Mercado Pago). La base decide otra vez al abrir
  return 'freed';
}

const isHttps = (raw: string): boolean => {
  try {
    return new URL(raw).protocol === 'https:';
  } catch {
    return false;
  }
};

/** Lo que haría que Mercado Pago rechazara la order, sin datos del alumno. null si se puede mandar */
function orderProblem(cart: MercadoPagoCart, appUrl: string, email: string): string | null {
  if (!isHttps(appUrl)) return 'APP_URL no es https';
  if (!ORDER_REFERENCE.test(cartReference(cart.checkoutId))) return 'La referencia no es válida';
  if (cart.lines.some((line) => line.title.trim() === '')) return 'Un renglón no tiene título';
  if (email.length > PAYER_EMAIL_MAX || !PAYER_EMAIL.test(email)) {
    return 'La cuenta no tiene un correo válido';
  }
  return null;
}

async function createCartOrder(
  cart: MercadoPagoCart,
  user: AuthenticatedUser,
  token: string,
  deps: CourseCheckoutDeps,
): Promise<MercadoPagoCartTurn> {
  const appUrl = deps.env.APP_URL ?? '';
  const payerEmail = (user.email ?? '').trim();
  const problem = orderProblem(cart, appUrl, payerEmail);
  if (problem !== null) {
    deps.log(`No se mandó a Mercado Pago la order de la compra ${cart.checkoutId}. ${problem}`);
    return 'provider';
  }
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
  const body = cartOrderBody({ appUrl, cart, oxxoExpiresDays, payerEmail });
  if (orderItemsCents(body.items) !== cart.amountCents) {
    deps.log(`Los renglones de la compra ${cart.checkoutId} no suman el total de la base`);
    return 'provider';
  }
  const reply = await deps.fetch(`${MERCADOPAGO_API}/v1/orders`, {
    method: 'POST',
    headers: {
      ...bearer(token),
      'content-type': 'application/json',
      // Una por intento. Si la misma petición se repite, Mercado Pago devuelve la misma order
      'x-idempotency-key': `cart-${cart.checkoutId}-${String(nowMs)}`,
    },
    body: JSON.stringify(body),
  });
  if (!reply.ok) {
    deps.log(
      `Mercado Pago rechazó la order de la compra ${cart.checkoutId}. ${await mercadoPagoOrderFailure(reply)}`,
    );
    return 'provider';
  }
  const created = asRecord(await reply.json());
  const orderId = asString(created.id);
  const url = asString(created.checkout_url);
  if (orderId === null || !ORDER_ID.test(orderId)) {
    deps.log(`Mercado Pago creó la order de la compra ${cart.checkoutId} sin id`);
    return 'provider';
  }
  // Mercado Pago debe cobrar lo mismo que la base, en pesos y para esta compra. Si no, la order se cancela
  const charged = centsOf(created.total_amount) ?? cart.amountCents;
  const reference = asString(created.external_reference);
  const currency = asString(created.currency);
  if (
    url === null ||
    !isMercadoPagoCheckoutUrl(url) ||
    charged !== cart.amountCents ||
    (currency !== null && currency.toUpperCase() !== 'MXN') ||
    (reference !== null && reference !== cartReference(cart.checkoutId))
  ) {
    const canceled = await cancelOrder(orderId, token, deps);
    deps.log(
      `La order de la compra ${cart.checkoutId} no tiene dirección, no cobra el total de la base o es de otra compra. ${canceled ? 'Se canceló' : 'No se pudo cancelar'}`,
    );
    return 'provider';
  }
  const attached = await callRpc(deps, 'attach_cart_session', {
    p_checkout: cart.checkoutId,
    p_session: orderId,
    p_expires_at: new Date(nowMs + CART_ORDER_MINUTES * 60_000).toISOString(),
  });
  if (!attached.ok || attached.data !== true) {
    // La order nueva no quedó ligada (la base falló, o la compra ya no la acepta porque se cerró u otra petición
    // ligó otra). Se cancela en Mercado Pago para que nadie pague una order que la compra no conoce
    const canceled = await cancelOrder(orderId, token, deps);
    deps.log(
      `No se pudo ligar la order a la compra ${cart.checkoutId}. ${canceled ? 'La order se canceló' : 'No se pudo cancelar'}`,
    );
    return attached.ok ? 'retry' : 'provider';
  }
  return { status: 'open', checkoutId: cart.checkoutId, url };
}

async function decideCartOrder(
  cart: MercadoPagoCart,
  orderId: string,
  token: string,
  deps: CourseCheckoutDeps,
  discard: boolean,
): Promise<MercadoPagoCartTurn> {
  let order: Json;
  try {
    order = await getFromMercadoPago(`/v1/orders/${orderId}`, token, deps.fetch);
  } catch (error) {
    deps.log(
      `Mercado Pago no contestó la order de la compra ${cart.checkoutId}. ${errorKind(error)}`,
    );
    return 'provider';
  }
  const status = asString(order.status) ?? '';
  if (status === 'action_required' && waitsForVoucher(order)) {
    // Una ficha de OXXO o una transferencia por pagar. Solo se cancela si el alumno dijo que ya no la va a pagar
    if (!discard) return { ...pendingPayment(cart.checkoutId), voucher: true };
    if (!(await cancelOrder(orderId, token, deps))) {
      deps.log(`Mercado Pago no canceló la ficha de la compra ${cart.checkoutId}`);
      return pendingPayment(cart.checkoutId);
    }
    return closeOrderCart(cart.checkoutId, orderId, 'canceled', deps);
  }
  // Un pago acreditado cuyo aviso no ha llegado, o uno en revisión. No se cierra
  if (LIVE_ORDER.has(status)) return pendingPayment(cart.checkoutId);
  if (!DEAD_ORDER.has(status)) {
    // Sin pago. Se ofrece su dirección los primeros 60 minutos
    const createdMs = Date.parse(asString(order.created_date) ?? '');
    const url = asString(order.checkout_url);
    const fresh =
      !Number.isNaN(createdMs) &&
      createdMs + CART_ORDER_MINUTES * 60_000 - deps.now() > ORDER_MARGIN_MS;
    if (fresh && url !== null && isMercadoPagoCheckoutUrl(url)) {
      return { status: 'open', checkoutId: cart.checkoutId, url };
    }
    // Vieja o sin dirección. Se cancela para abrir otra. Si no se deja cancelar, alguien empezó a pagarla
    if (!(await cancelOrder(orderId, token, deps))) {
      deps.log(`Mercado Pago no canceló la order vieja de la compra ${cart.checkoutId}`);
      return pendingPayment(cart.checkoutId);
    }
  }
  if (status === 'failed' && !(await cancelOrder(orderId, token, deps))) {
    // No se sabe si todavía se puede pagar, o se pagó en ese momento. No se cierra, y el siguiente intento lo decide
    deps.log(`Mercado Pago no canceló la order fallida de la compra ${cart.checkoutId}`);
    return 'provider';
  }
  // Cancelada, vencida o fallida, y sin pagos vivos. Se cierra por su sesión y se abre otra
  return closeOrderCart(cart.checkoutId, orderId, 'expired', deps);
}

/** Cierra la compra cuya order ya no cobra nada, para abrir otra */
async function closeOrderCart(
  checkoutId: string,
  orderId: string,
  status: 'expired' | 'canceled',
  deps: CourseCheckoutDeps,
): Promise<MercadoPagoCartTurn> {
  const closed = await callRpc(deps, 'close_cart_for_session', {
    p_checkout: checkoutId,
    p_session: orderId,
    p_status: status,
  });
  if (!closed.ok) {
    deps.log(`close_cart_for_session falló ${String(closed.status)} ${closed.code}`);
    return 'provider';
  }
  // false es que ya no estaba pendiente (el aviso de Mercado Pago llegó primero, o se pagó) o que otra petición ya le
  // ligó otra order. No hay un pago en espera que enseñar. La base decide otra vez al abrir, y si se pagó lo dice
  return 'retry';
}

/**
 * Los pagos de una compra de antes del cambio, del más nuevo al más viejo. Solo los que de verdad son de esa compra,
 * por si la búsqueda devolviera otros. Se busca con la referencia de antes, que es la que llevan.
 * Lanza si Mercado Pago no contesta
 */
async function paymentsOfCart(
  checkoutId: string,
  token: string,
  fetchImpl: typeof fetch,
): Promise<Json[]> {
  const query = new URLSearchParams({
    external_reference: `${LEGACY_REFERENCE_PREFIX}${checkoutId}`,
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

// ---------------------------------------------------------------------------------------------
// Los avisos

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
  deps: Pick<MercadoPagoCartWebhookDeps, 'log' | 'rpc'>,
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

/** La order sin los datos del pagador. Fuera payer y, en cada pago, la tarjeta y el token del medio de pago */
export function withoutOrderPayerData(order: Json): Json {
  const kept = withoutPayerData(order);
  const transactions = asRecord(kept.transactions);
  if (Array.isArray(transactions.payments)) {
    kept.transactions = {
      ...transactions,
      payments: asArray(transactions.payments).map((item) => {
        const { card: _card, ...payment } = asRecord(item);
        const method = asRecord(payment.payment_method);
        if ('token' in method) {
          const { token: _token, ...rest } = method;
          payment.payment_method = rest;
        }
        return payment;
      }),
    };
  }
  return kept;
}

/** El pago de la order que cuenta. El acreditado si hay, si no el último intento. null si no trae pagos */
function paymentOfOrder(order: Json): Json | null {
  const payments = asArray(asRecord(order.transactions).payments).map((item) => asRecord(item));
  if (payments.length === 0) return null;
  return (
    payments.find((payment) => asString(payment.status) === 'processed') ??
    payments[payments.length - 1] ??
    null
  );
}

/** Si el pago de una order espera a que el alumno pague una ficha o una transferencia */
function waitsForVoucher(order: Json): boolean {
  const detail = asString(order.status_detail);
  if (detail === 'waiting_payment' || detail === 'waiting_transfer') {
    const payment = paymentOfOrder(order);
    const type = asString(asRecord(payment?.payment_method).type);
    // Sin el tipo se confía en el detalle. Una tarjeta con 3DS trae pending_challenge, no estos
    return type === null || VOUCHER_TYPES.has(type);
  }
  return false;
}

/** Una duración ISO 8601 de días, horas y minutos (P3D, PT72H) en milisegundos. null si no se lee */
function durationMs(value: unknown): number | null {
  const parts = /^P(?:(\d{1,3})D)?(?:T(?:(\d{1,4})H)?(?:(\d{1,5})M)?)?$/.exec(
    asString(value) ?? '',
  );
  if (!parts) return null;
  const [days, hours, minutes] = [parts[1], parts[2], parts[3]].map((part) => Number(part ?? 0));
  const total = (((days ?? 0) * 24 + (hours ?? 0)) * 60 + (minutes ?? 0)) * 60_000;
  return total > 0 ? total : null;
}

/**
 * Hasta cuándo se puede pagar la ficha. La fecha del pago si viene. Si no, la duración del pago o de la order (P3D)
 * contada desde que se creó la order. null si nada se lee
 */
function voucherExpiry(order: Json, payment: Json | null): string | null {
  const dated = isoOf(payment?.date_of_expiration) ?? isoOf(payment?.expiration_time);
  if (dated !== null) return dated;
  const createdMs = Date.parse(asString(order.created_date) ?? '');
  const lasts = durationMs(payment?.expiration_time) ?? durationMs(order.expiration_time);
  return Number.isNaN(createdMs) || lasts === null
    ? null
    : new Date(createdMs + lasts).toISOString();
}

/**
 * Una order del carrito, leída de GET /v1/orders/{id}. processed liquida la compra (también si ya tiene una
 * devolución parcial), action_required con ficha o transferencia alarga su vencimiento, canceled y expired la cierran,
 * failed no cambia nada (el alumno puede reintentar), refunded y charged_back la revierten (salvo charged_back
 * reimbursed, que es un contracargo que ganó el vendedor). Devuelve la respuesta para Mercado Pago, 200, 500 o 502
 */
/**
 * Monto con el que se liquida una order pagada. Lo que se compara contra la compra es el precio
 * de la order (`total_amount`). `total_paid_amount` puede venir más alto cuando el alumno paga a
 * meses con intereses, porque suma el costo del financiamiento que cobra Mercado Pago, y eso no
 * debe leerse como un monto que no cuadra. Si lo pagado viene por debajo del precio, sí se manda
 * lo pagado, para que la base lo detenga.
 */
export function settledCentsOfOrder(order: Json): number | null {
  const price = centsOf(order.total_amount);
  const paid = centsOf(order.total_paid_amount);
  if (paid === null || paid <= 0) return price;
  if (price === null) return paid;
  return paid >= price ? price : paid;
}

export async function handleMercadoPagoCartOrder(
  order: Json,
  deps: MercadoPagoCartWebhookDeps,
): Promise<Response> {
  const outcome = await applyMercadoPagoCartOrder(order, deps);
  return outcome.step === 'failed' ? text(outcome.line, 500) : done(outcome.line);
}

/** Lo que pasó al aplicar una order del carrito */
export interface CartOrderOutcome {
  /**
   * El camino que tomó. ignored si no trae compra, id o estado válidos, settle si se mandó a liquidar, wait si espera
   * una ficha o una transferencia, close si se mandó a cerrar, reverse si se mandó a revertir, none si su estado no
   * cambia la compra y failed si la base falló
   */
  step: 'ignored' | 'settle' | 'wait' | 'close' | 'reverse' | 'none' | 'failed';
  /** Lo que el aviso le contesta a Mercado Pago. En settle y en reverse es el status de la base, o Sin compra */
  line: string;
}

/**
 * Aplica una order del carrito a la base, estado por estado. Es el único camino. Lo usan el aviso
 * (handleMercadoPagoCartOrder) y la consulta del admin de un pago que se quedó pendiente (coursePaymentRecheck.ts), que
 * pasa su propio prefijo para que su id de aviso no choque con el del aviso de Mercado Pago. Nunca lanza
 */
export async function applyMercadoPagoCartOrder(
  order: Json,
  deps: Pick<MercadoPagoCartWebhookDeps, 'now' | 'log' | 'rpc'>,
  eventPrefix = '',
): Promise<CartOrderOutcome> {
  const out = (line: string, step: CartOrderOutcome['step'] = 'none'): CartOrderOutcome => ({
    step,
    line,
  });
  const checkoutId = cartCheckoutOfOrder(order);
  const orderId = asString(order.id);
  const status = asString(order.status);
  const detail = asString(order.status_detail) ?? '';
  if (checkoutId === null || orderId === null || !ORDER_ID.test(orderId) || status === null) {
    deps.log('Llegó una order del carrito de Mercado Pago sin compra, id o estado válidos');
    return out('Ignorado', 'ignored');
  }
  const eventId = `${eventPrefix}${orderId}:${status}`;
  const payment = paymentOfOrder(order);
  try {
    switch (status) {
      case 'processed': {
        const paid = settledCentsOfOrder(order);
        const settled = await applyRpc(deps, 'settle_course_checkout', {
          p_checkout: checkoutId,
          p_paid_at:
            isoOf(order.last_updated_date) ??
            isoOf(order.created_date) ??
            new Date(deps.now()).toISOString(),
          p_payment_intent: orderId,
          p_amount_cents: paid,
          p_currency: asString(order.currency)?.toLowerCase() ?? 'mxn',
          p_event_id: eventId,
          p_payload: withoutOrderPayerData(order),
        });
        const result = asString(asRecord(settled?.data).status) ?? 'Sin compra';
        if (result === 'amount_mismatch' || result === 'closed' || result === 'intent_conflict') {
          deps.log(
            `La order ${orderId} de la compra ${checkoutId} quedó como incidente ${result}. Revísala en Mercado Pago`,
          );
        }
        return out(result, 'settle');
      }
      case 'action_required': {
        if (!waitsForVoucher(order)) return out('Sin cambios');
        const noted = await applyRpc(deps, 'note_mercadopago_cart_pending', {
          p_checkout: checkoutId,
          p_expires_at: voucherExpiry(order, payment),
        });
        if (noted === null) return out('Sin compra', 'wait');
        return out(noted.data === true ? 'Pendiente' : 'Sin cambios', 'wait');
      }
      case 'canceled':
      case 'cancelled':
      case 'expired': {
        // Por su sesión. Una order que la compra ya no usa (se reemplazó o nunca quedó ligada) no debe cerrar la compra,
        // porque la order que sí usa puede seguir viva y pagarse
        const closed = await applyRpc(deps, 'close_cart_for_session', {
          p_checkout: checkoutId,
          p_session: orderId,
          p_status: 'expired',
        });
        if (closed === null) return out('Sin compra', 'close');
        return out(closed.data === true ? 'Cerrada' : 'Sin cambios', 'close');
      }
      case 'refunded':
      case 'charged_back': {
        if (status === 'charged_back' && detail === 'reimbursed') return out('Sin cambios');
        // refunded es la devolución completa. Una parcial deja la order en processed con partially_refunded
        const reversed = await applyRpc(deps, 'reverse_course_checkout', {
          p_checkout: checkoutId,
          p_reason: status === 'refunded' ? 'refund' : 'chargeback',
          p_event_id: eventId,
          p_payload: withoutOrderPayerData(order),
          p_payment_intent: orderId,
        });
        return out(asString(asRecord(reversed?.data).status) ?? 'Sin compra', 'reverse');
      }
      default:
        // created, processing, in_review y failed no cambian la compra
        return out('Sin cambios');
    }
  } catch {
    deps.log(`La order ${orderId} de la compra ${checkoutId} no se pudo aplicar (${status})`);
    return out('No se pudo aplicar', 'failed');
  }
}
