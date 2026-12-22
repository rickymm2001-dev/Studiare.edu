// Cotizar y pagar el carrito de cursos (docs/CARRITO_Y_CUPONES.md). El navegador solo manda qué cursos, la forma de
// pago, el código del cupón y el total que vio. Todo precio, descuento y total sale del servidor (quote_course_cart y
// create-cart-checkout) y aquí solo se valida con zod y se traduce. Nada se calcula en el cliente. Sigue el patrón de
// courseCheckout.ts
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { isAllowedCheckoutUrl } from '@/data/payments/checkout';
import { functionErrorBody } from '@/data/payments/functionError';
import { CART_METHODS, deniedReason, type CartMethod } from './courseCheckout';
import { forgetVoucherDiscard, rememberVoucherDiscard } from './voucherDiscard';

export { CART_METHODS, type CartMethod };

export type CartCouponReason =
  | 'not_found'
  | 'inactive'
  | 'not_started'
  | 'expired'
  | 'exhausted'
  | 'user_limit'
  | 'not_applicable'
  | 'too_many_attempts';

const COUPON_REASONS: readonly CartCouponReason[] = [
  'not_found',
  'inactive',
  'not_started',
  'expired',
  'exhausted',
  'user_limit',
  'not_applicable',
  'too_many_attempts',
];

const asCouponReason = (value: unknown): CartCouponReason | undefined =>
  COUPON_REASONS.find((reason) => reason === value);

// ---------------------------------------------------------------------------------------------
// La cotización

export interface QuoteLine {
  productId: string;
  title: string;
  kind: 'lesson' | 'block' | 'subject' | null;
  listMxn: number;
  discountMxn: number;
  chargedMxn: number;
}

/** Los créditos por invitar que la base deja usar en este carrito. 1 crédito vale 1 peso */
export interface QuoteCredits {
  availableMxn: number;
  /** Los que caben en esta compra, con sus topes y sobre el precio ya descontado con el cupón */
  usableMxn: number;
  /** Qué parte de lo que queda por pagar se puede cubrir, en por ciento */
  maxSharePercent: number;
  /**
   * El servidor ya junta los créditos con un cupón (20270204000001). Con la base de antes es false y el carrito enseña la regla
   * de antes
   */
  withCoupon: boolean;
  /**
   * El cobro mínimo de una compra, solo si por él no cupieron más créditos. Lo que falta por pagar es 0 o llega al mínimo,
   * nunca algo que la pasarela no cobre
   */
  heldForMinMxn?: number;
}

export interface CartQuote {
  lines: QuoteLine[];
  listMxn: number;
  discountMxn: number;
  chargedMxn: number;
  /** El total en centavos, el que se manda de vuelta como expectedTotalCents. 0 si los créditos lo cubrieron todo */
  amountCents: number;
  couponCode: string | null;
  /** Los créditos que ya están restados del total. Cero si no se usan */
  creditsMxn: number;
  /** null cuando los créditos están apagados */
  credits: QuoteCredits | null;
  /** El monto más alto que se paga en OXXO, o null si el servidor no puso tope */
  oxxoMaxMxn: number | null;
}

export type QuoteRejection =
  | 'invalid'
  | 'too_many_items'
  | 'unavailable'
  | 'no_price'
  | 'already_owned'
  | 'cart_overlap'
  | 'coupon_invalid'
  | 'min_charge';

export type QuoteFailure =
  | {
      ok: false;
      reason: QuoteRejection;
      productId?: string;
      productIds?: string[];
      couponReason?: CartCouponReason;
      maxItems?: number;
      minChargeMxn?: number;
      /** Con min_charge, los créditos que alcanzan para cubrir toda la compra y salir del bloqueo */
      credits?: QuoteCredits;
      oxxoMaxMxn: number | null;
    }
  | { ok: false; reason: 'unauthorized' | 'device' | 'failed' };

export type QuoteResult = { ok: true; quote: CartQuote } | QuoteFailure;

const Num = z.coerce.number();
const NullableNum = z.union([z.null(), Num]).optional();

const QuoteLineSchema = z.object({
  product_id: z.uuid(),
  title: z.string(),
  kind: z.enum(['lesson', 'block', 'subject']).nullable().optional(),
  list_mxn: Num,
  discount_mxn: Num,
  charged_mxn: Num,
});

const CreditsSchema = z.object({
  available_mxn: Num,
  usable_mxn: Num,
  max_share_percent: Num,
  // Los dos llegan desde 20270204000001. limited_by_min viene siempre, así que también dice que la regla nueva está activa
  limited_by_min: z.boolean().optional(),
  min_charge_mxn: NullableNum,
});

const creditsOf = (row: z.infer<typeof CreditsSchema>): QuoteCredits => ({
  availableMxn: row.available_mxn,
  usableMxn: row.usable_mxn,
  maxSharePercent: row.max_share_percent,
  withCoupon: row.limited_by_min !== undefined,
  ...(row.limited_by_min === true && typeof row.min_charge_mxn === 'number'
    ? { heldForMinMxn: row.min_charge_mxn }
    : {}),
});

const QuoteOkSchema = z.object({
  ok: z.literal(true),
  lines: z.array(QuoteLineSchema).min(1),
  list_total_mxn: Num,
  discount_total_mxn: Num,
  charged_total_mxn: Num,
  amount_cents: z.coerce.number().int().nonnegative(),
  coupon_code: z.string().nullable().optional(),
  credits_total_mxn: Num.optional(),
  credits: CreditsSchema.nullable().optional(),
  oxxo_max_mxn: NullableNum,
});

const REJECTIONS: readonly QuoteRejection[] = [
  'invalid',
  'too_many_items',
  'unavailable',
  'no_price',
  'already_owned',
  'cart_overlap',
  'coupon_invalid',
  'min_charge',
];

const QuoteRejectedSchema = z.object({
  ok: z.literal(false),
  reason: z.string(),
  product_id: z.uuid().optional(),
  product_ids: z.array(z.uuid()).optional(),
  coupon_reason: z.string().optional(),
  max_items: Num.optional(),
  min_charge_mxn: Num.optional(),
  credits: CreditsSchema.nullable().optional(),
  oxxo_max_mxn: NullableNum,
});

/**
 * Cotiza el carrito con la función del servidor. No reserva nada. Pide sesión desde el dispositivo activo. useCredits en
 * null es que el alumno no ha dicho nada, y no viaja. Entonces la base solo los aplica si ya hay una compra en espera de
 * estos mismos cursos que los usa
 */
export async function quoteCart(
  cloud: SupabaseClient,
  productIds: readonly string[],
  couponCode: string | null,
  useCredits: boolean | null = null,
): Promise<QuoteResult> {
  try {
    const reply = await cloud.rpc('quote_course_cart', {
      p_products: [...productIds],
      p_coupon: couponCode !== null && couponCode.trim() !== '' ? couponCode.trim() : null,
      ...(useCredits === null ? {} : { p_use_credits: useCredits }),
    });
    if (reply.error) {
      // 28000 es no hay sesión y 42501 es que este dispositivo no es el activo de la cuenta
      if (reply.error.code === '28000') return { ok: false, reason: 'unauthorized' };
      if (reply.error.code === '42501') return { ok: false, reason: 'device' };
      return { ok: false, reason: 'failed' };
    }
    const accepted = QuoteOkSchema.safeParse(reply.data);
    if (accepted.success) {
      const data = accepted.data;
      return {
        ok: true,
        quote: {
          lines: data.lines.map((line) => ({
            productId: line.product_id,
            title: line.title,
            kind: line.kind ?? null,
            listMxn: line.list_mxn,
            discountMxn: line.discount_mxn,
            chargedMxn: line.charged_mxn,
          })),
          listMxn: data.list_total_mxn,
          discountMxn: data.discount_total_mxn,
          chargedMxn: data.charged_total_mxn,
          amountCents: data.amount_cents,
          couponCode: data.coupon_code ?? null,
          creditsMxn: data.credits_total_mxn ?? 0,
          credits: data.credits ? creditsOf(data.credits) : null,
          oxxoMaxMxn: data.oxxo_max_mxn ?? null,
        },
      };
    }
    const rejected = QuoteRejectedSchema.safeParse(reply.data);
    if (!rejected.success) return { ok: false, reason: 'failed' };
    const data = rejected.data;
    const reason = REJECTIONS.find((candidate) => candidate === data.reason);
    if (!reason) return { ok: false, reason: 'failed' };
    const couponReason = asCouponReason(data.coupon_reason);
    return {
      ok: false,
      reason,
      ...(data.product_id ? { productId: data.product_id } : {}),
      ...(data.product_ids ? { productIds: data.product_ids } : {}),
      ...(reason === 'coupon_invalid' ? { couponReason: couponReason ?? 'not_found' } : {}),
      ...(data.max_items !== undefined ? { maxItems: data.max_items } : {}),
      ...(data.min_charge_mxn !== undefined ? { minChargeMxn: data.min_charge_mxn } : {}),
      ...(data.credits ? { credits: creditsOf(data.credits) } : {}),
      oxxoMaxMxn: data.oxxo_max_mxn ?? null,
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ---------------------------------------------------------------------------------------------
// El cobro

export type CartCheckoutFailureReason =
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
  | 'not_configured'
  /** Pasó el tope de peticiones de la función (429) */
  | 'rate_limited'
  | 'unsafe_url'
  | 'failed';

const KNOWN: readonly CartCheckoutFailureReason[] = [
  'invalid',
  'unauthorized',
  'unavailable',
  'no_price',
  'already_owned',
  'pending_overlap',
  'cart_overlap',
  'too_many_items',
  'coupon_invalid',
  'price_changed',
  'method_limit',
  'min_charge',
  'provider',
  'not_configured',
  'rate_limited',
];

export type CartCheckoutResult =
  | { ok: true; kind: 'open'; checkoutId: string; url: string }
  /** El cupón y los créditos la dejaron en 0. No hubo pasarela y el acceso ya está dado */
  | { ok: true; kind: 'paid'; checkoutId: string }
  | {
      ok: true;
      kind: 'pending_payment';
      checkoutId: string;
      method: CartMethod;
      /** Es una ficha de OXXO o una transferencia sin pagar. El alumno puede seguirla o cancelarla */
      voucher?: true;
    }
  /** Con ui wallet. El secreto de la sesión de los botones de Apple Pay y Google Pay. No se guarda */
  | { ok: true; kind: 'wallet'; checkoutId: string; clientSecret: string }
  | {
      ok: false;
      reason: CartCheckoutFailureReason;
      /** El total nuevo, en centavos, cuando el precio cambió */
      amountCents?: number;
      couponReason?: CartCouponReason;
      productId?: string;
      /** Con pending_overlap, la ficha sin pagar de otra compra que estorba a esta */
      waiting?: WaitingVoucher;
    };

/** Una ficha de OXXO o una transferencia sin pagar, de una compra con carrito o de una orden suelta */
export interface WaitingVoucher {
  kind: 'checkout' | 'order';
  id: string;
}

function waitingOf(body: Record<string, unknown> | null): WaitingVoucher | null {
  if (body?.voucher !== true) return null;
  const checkout = z.uuid().safeParse(body.checkoutId);
  if (checkout.success) return { kind: 'checkout', id: checkout.data };
  const order = z.uuid().safeParse(body.orderId);
  return order.success ? { kind: 'order', id: order.data } : null;
}

const OpenSchema = z.object({ status: z.literal('open'), checkoutId: z.uuid(), url: z.string() });
const PaidSchema = z.object({ status: z.literal('paid'), checkoutId: z.uuid() });
const WalletSchema = z.object({
  status: z.literal('wallet'),
  checkoutId: z.uuid(),
  clientSecret: z.string().min(1),
});
const PendingSchema = z.object({
  status: z.literal('pending_payment'),
  checkoutId: z.uuid(),
  method: z.enum(CART_METHODS),
  voucher: z.literal(true).optional(),
  /** La base ya sabe reemplazar una compra en espera. Sin esto no se ofrece cancelar fuera del carrito */
  canReplace: z.literal(true).optional(),
});

export interface CartCheckoutInput {
  productIds: readonly string[];
  /** mercadopago solo con la bandera courseMercadoPago. Las demás son de Stripe */
  method: CartMethod;
  couponCode: string | null;
  /** El total que el alumno vio, en centavos. Si la base calcula otro no abre nada y contesta el nuevo */
  expectedTotalCents: number;
  /** true cuando el total que vio ya trae créditos restados */
  useCredits?: boolean;
  /** Solo con card y la bandera courseWallets. Pide la sesión de los botones de Apple Pay y Google Pay */
  wallet?: boolean;
  /** La ficha en espera que el alumno dijo que ya no va a pagar. El servidor la cancela antes de abrir esta compra */
  discardCheckoutId?: string;
}

// La última compra que abrió los botones de Apple Pay y Google Pay en este navegador. Si el alumno cambia el carrito
// o elige Mercado Pago, viaja como release para que el servidor venza esa sesión sin pagar antes de abrir otra
const WALLET_RELEASE_KEY = 'studiare.wallet-release.v1';

const ReleaseSchema = z.object({
  productIds: z.array(z.uuid()).min(1),
  couponCode: z.string().nullable(),
  expectedTotalCents: z.number().int().positive(),
  useCredits: z.boolean().optional(),
});
type WalletRelease = z.infer<typeof ReleaseSchema>;

function walletStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

function readRelease(): WalletRelease | null {
  try {
    const raw = walletStorage()?.getItem(WALLET_RELEASE_KEY);
    if (!raw) return null;
    const parsed = ReleaseSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function writeRelease(value: WalletRelease | null): void {
  try {
    const target = walletStorage();
    if (!target) return;
    if (value === null) target.removeItem(WALLET_RELEASE_KEY);
    else target.setItem(WALLET_RELEASE_KEY, JSON.stringify(value));
  } catch {
    // Sin almacenamiento la sesión anterior vence sola a los 31 minutos
  }
}

function releaseOf(input: CartCheckoutInput): WalletRelease {
  return {
    productIds: [...input.productIds],
    couponCode: input.couponCode,
    expectedTotalCents: input.expectedTotalCents,
    ...(input.useCredits ? { useCredits: true } : {}),
  };
}

const sameRelease = (a: WalletRelease, b: WalletRelease) =>
  JSON.stringify({ ...a, useCredits: a.useCredits ?? false }) ===
  JSON.stringify({ ...b, useCredits: b.useCredits ?? false });

/** Pide la compra a create-cart-checkout. Ningún monto viaja desde aquí salvo el total que el alumno vio */
export async function startCartCheckout(
  cloud: SupabaseClient,
  input: CartCheckoutInput,
): Promise<CartCheckoutResult> {
  const asWallet = input.wallet === true && input.method === 'card';
  const previous = readRelease();
  const release =
    previous && !(asWallet && sameRelease(previous, releaseOf(input))) ? previous : null;
  try {
    const reply = await cloud.functions.invoke<unknown>('create-cart-checkout', {
      body: {
        productIds: [...input.productIds],
        method: input.method,
        couponCode: input.couponCode,
        expectedTotalCents: input.expectedTotalCents,
        ...(input.useCredits ? { useCredits: true } : {}),
        ...(asWallet ? { ui: 'wallet' } : {}),
        ...(release ? { release } : {}),
        ...(input.discardCheckoutId ? { discardCheckoutId: input.discardCheckoutId } : {}),
      },
    });
    if (reply.error) {
      const body = await functionErrorBody(reply.error);
      const code = typeof body?.error === 'string' ? body.error : null;
      const reason = KNOWN.find((candidate) => candidate === code) ?? 'failed';
      const cents = typeof body?.amountCents === 'number' ? body.amountCents : null;
      const couponReason = asCouponReason(body?.couponReason);
      const productId = typeof body?.productId === 'string' ? body.productId : null;
      const waiting = reason === 'pending_overlap' ? waitingOf(body) : null;
      // Este voucher solo sale cuando la base dijo cuál compra estorba, así que ya sabe reemplazarla
      if (waiting) rememberVoucherDiscard();
      else if (input.discardCheckoutId && reason === 'pending_overlap') forgetVoucherDiscard();
      return {
        ok: false,
        reason,
        ...(waiting ? { waiting } : {}),
        ...(reason === 'price_changed' && cents !== null && Number.isFinite(cents)
          ? { amountCents: cents }
          : {}),
        ...(reason === 'coupon_invalid' ? { couponReason: couponReason ?? 'not_found' } : {}),
        ...(productId ? { productId } : {}),
      };
    }
    const open = OpenSchema.safeParse(reply.data);
    if (open.success) {
      // Con Mercado Pago la dirección es la de Checkout Pro (init_point). Con lo demás, la de Stripe
      const provider = input.method === 'mercadopago' ? 'mercadopago' : 'stripe';
      if (!isAllowedCheckoutUrl(open.data.url, provider))
        return { ok: false, reason: 'unsafe_url' };
      // La sesión anterior de los botones ya se venció en el servidor
      if (release) writeRelease(null);
      return { ok: true, kind: 'open', checkoutId: open.data.checkoutId, url: open.data.url };
    }
    const wallet = WalletSchema.safeParse(reply.data);
    if (wallet.success && asWallet) {
      writeRelease(releaseOf(input));
      return {
        ok: true,
        kind: 'wallet',
        checkoutId: wallet.data.checkoutId,
        clientSecret: wallet.data.clientSecret,
      };
    }
    const paid = PaidSchema.safeParse(reply.data);
    if (paid.success) {
      if (release) writeRelease(null);
      return { ok: true, kind: 'paid', checkoutId: paid.data.checkoutId };
    }
    const pending = PendingSchema.safeParse(reply.data);
    if (pending.success) {
      if (pending.data.canReplace) rememberVoucherDiscard();
      else if (input.discardCheckoutId) forgetVoucherDiscard();
      return {
        ok: true,
        kind: 'pending_payment',
        checkoutId: pending.data.checkoutId,
        method: pending.data.method,
        ...(pending.data.voucher ? { voucher: true as const } : {}),
      };
    }
    return { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ---------------------------------------------------------------------------------------------
// El estado de una compra con carrito

export type CheckoutState = 'pending' | 'paid' | 'expired' | 'failed' | 'canceled';

const ItemSchema = z.object({
  order_id: z.uuid(),
  product_id: z.uuid(),
  title: z.string().nullable(),
  status: z.string(),
  charged_mxn: Num,
  discount_mxn: Num,
  credits_mxn: Num.optional(),
  has_access: z.boolean(),
});

const CheckoutRowSchema = z.object({
  id: z.uuid(),
  status: z.enum(['pending', 'paid', 'expired', 'failed', 'canceled']),
  method: z.enum(CART_METHODS).nullable(),
  list_total_mxn: Num,
  discount_total_mxn: Num,
  charged_total_mxn: Num,
  coupon_code: z.string().nullable(),
  paid_at: z.string().nullable(),
  expires_at: z.string().nullable(),
  items: z.array(ItemSchema),
});

export interface CheckoutItem {
  orderId: string;
  productId: string;
  title: string | null;
  status: string;
  chargedMxn: number;
  discountMxn: number;
  /** Los créditos que cubrieron parte de este curso */
  creditsMxn: number;
  hasAccess: boolean;
}

export interface CheckoutStatus {
  id: string;
  status: CheckoutState;
  method: CartMethod | null;
  listMxn: number;
  discountMxn: number;
  chargedMxn: number;
  couponCode: string | null;
  paidAt: string | null;
  expiresAt: string | null;
  items: CheckoutItem[];
}

export type CheckoutStatusResult =
  | { ok: true; checkout: CheckoutStatus }
  | { ok: false; reason: 'not_found' | 'device' | 'signed_out' | 'failed' };

/** Estado de una compra propia, por my_checkout_status. Otra compra o una que no existe da not_found */
export async function fetchCheckoutStatus(
  cloud: SupabaseClient,
  checkoutId: string,
): Promise<CheckoutStatusResult> {
  try {
    const reply = await cloud.rpc('my_checkout_status', { p_checkout: checkoutId });
    if (reply.error) {
      if (reply.error.code !== '42501') return { ok: false, reason: 'failed' };
      return { ok: false, reason: await deniedReason(cloud) };
    }
    const rows: unknown = reply.data;
    if (!Array.isArray(rows)) return { ok: false, reason: 'failed' };
    if (rows.length === 0) return { ok: false, reason: 'not_found' };
    const parsed = CheckoutRowSchema.safeParse(rows[0]);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const row = parsed.data;
    return {
      ok: true,
      checkout: {
        id: row.id,
        status: row.status,
        method: row.method,
        listMxn: row.list_total_mxn,
        discountMxn: row.discount_total_mxn,
        chargedMxn: row.charged_total_mxn,
        couponCode: row.coupon_code,
        paidAt: row.paid_at,
        expiresAt: row.expires_at,
        items: row.items.map((item) => ({
          orderId: item.order_id,
          productId: item.product_id,
          title: item.title,
          status: item.status,
          chargedMxn: item.charged_mxn,
          discountMxn: item.discount_mxn,
          creditsMxn: item.credits_mxn ?? 0,
          hasAccess: item.has_access,
        })),
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
