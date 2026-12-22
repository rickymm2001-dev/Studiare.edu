// Cliente de la compra de un curso (B1, docs/STRIPE.md). El navegador solo manda qué producto y con qué método.
// El servidor decide el precio, a nombre de quién se paga y qué sesión se abre. La dirección que vuelve se revisa
// contra el dominio de Stripe antes de abrirla. Ningún monto viaja desde aquí
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { isAllowedCheckoutUrl } from '@/data/payments/checkout';
import { functionErrorCode } from '@/data/payments/functionError';

/** Las formas de pago de la compra directa con Stripe (create-course-checkout) */
export type CourseMethod = 'card' | 'oxxo' | 'spei';

/**
 * Las formas de pago del carrito (create-cart-checkout). Mercado Pago solo entra por el carrito, también cuando se compra un
 * solo curso con la bandera courseMercadoPago. Una orden hija de una compra con Mercado Pago lleva ese método
 */
export type CartMethod = CourseMethod | 'mercadopago';
export const CART_METHODS = [
  'card',
  'oxxo',
  'spei',
  'mercadopago',
] as const satisfies readonly CartMethod[];

export type CourseCheckoutFailure =
  | 'invalid'
  | 'unauthorized'
  | 'unavailable'
  | 'no_price'
  | 'already_owned'
  | 'pending_overlap'
  | 'not_configured'
  /** Pasó el tope de peticiones de la función (429) */
  | 'rate_limited'
  | 'unsafe_url'
  | 'failed';

export type CourseCheckoutResult =
  | { ok: true; kind: 'open'; orderId: string; url: string }
  | { ok: true; kind: 'pending_payment'; orderId: string; method: CourseMethod }
  | { ok: false; reason: CourseCheckoutFailure };

const OpenSchema = z.object({
  status: z.literal('open'),
  orderId: z.uuid(),
  url: z.string(),
});
const PendingSchema = z.object({
  status: z.literal('pending_payment'),
  orderId: z.uuid(),
  method: z.enum(['card', 'oxxo', 'spei']),
});

const KNOWN: readonly CourseCheckoutFailure[] = [
  'invalid',
  'unauthorized',
  'unavailable',
  'no_price',
  'already_owned',
  'pending_overlap',
  'not_configured',
  'rate_limited',
];

export async function startCourseCheckout(
  cloud: SupabaseClient,
  productId: string,
  method: CourseMethod,
): Promise<CourseCheckoutResult> {
  try {
    const reply = await cloud.functions.invoke<unknown>('create-course-checkout', {
      body: { productId, method },
    });
    if (reply.error) {
      const code = await functionErrorCode(reply.error);
      return { ok: false, reason: KNOWN.find((reason) => reason === code) ?? 'failed' };
    }
    const open = OpenSchema.safeParse(reply.data);
    if (open.success) {
      if (!isAllowedCheckoutUrl(open.data.url, 'stripe'))
        return { ok: false, reason: 'unsafe_url' };
      return { ok: true, kind: 'open', orderId: open.data.orderId, url: open.data.url };
    }
    const pending = PendingSchema.safeParse(reply.data);
    if (pending.success) {
      return {
        ok: true,
        kind: 'pending_payment',
        orderId: pending.data.orderId,
        method: pending.data.method,
      };
    }
    return { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type OrderState =
  'pending' | 'paid' | 'expired' | 'failed' | 'canceled' | 'refunded' | 'disputed';

const OrderRowSchema = z.object({
  id: z.uuid(),
  status: z.enum(['pending', 'paid', 'expired', 'failed', 'canceled', 'refunded', 'disputed']),
  // Una orden hija de una compra con carrito puede ser de Mercado Pago
  method: z.enum(CART_METHODS).nullable(),
  title: z.string().nullable(),
  charged_mxn: z.coerce.number(),
  paid_at: z.string().nullable(),
  expires_at: z.string().nullable(),
  has_access: z.boolean(),
});

export interface OrderStatus {
  id: string;
  status: OrderState;
  method: CartMethod | null;
  title: string | null;
  chargedMxn: number;
  paidAt: string | null;
  expiresAt: string | null;
  hasAccess: boolean;
}

export type OrderStatusResult =
  | { ok: true; order: OrderStatus }
  | { ok: false; reason: 'not_found' | 'device' | 'signed_out' | 'failed' };

/**
 * Por qué el servidor negó ver una compra. Sin sesión (quien vuelve de pagar en otro navegador, o con la sesión
 * vencida) la base contesta el mismo 42501 que la barrera del dispositivo único, y decirle a esa persona que su
 * cuenta está en otro dispositivo sería falso
 */
export async function deniedReason(cloud: SupabaseClient): Promise<'device' | 'signed_out'> {
  try {
    const { data } = await cloud.auth.getSession();
    return data.session === null ? 'signed_out' : 'device';
  } catch {
    return 'device';
  }
}

/** Estado de una orden propia, por la función my_order_status. Otra orden o una que no existe da not_found */
export async function fetchOrderStatus(
  cloud: SupabaseClient,
  orderId: string,
): Promise<OrderStatusResult> {
  try {
    const reply = await cloud.rpc('my_order_status', { p_order: orderId });
    if (reply.error) {
      // La barrera del dispositivo único contesta 42501. El pago se registra igual, solo no se puede ver desde aquí
      if (reply.error.code !== '42501') return { ok: false, reason: 'failed' };
      return { ok: false, reason: await deniedReason(cloud) };
    }
    const rows: unknown = reply.data;
    if (!Array.isArray(rows)) return { ok: false, reason: 'failed' };
    if (rows.length === 0) return { ok: false, reason: 'not_found' };
    const parsed = OrderRowSchema.safeParse(rows[0]);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const row = parsed.data;
    return {
      ok: true,
      order: {
        id: row.id,
        status: row.status,
        method: row.method,
        title: row.title,
        chargedMxn: row.charged_mxn,
        paidAt: row.paid_at,
        expiresAt: row.expires_at,
        hasAccess: row.has_access,
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

const OfferRowSchema = z.object({ amount_mxn: z.coerce.number() });

/** El precio vigente de un producto, de la vista current_product_prices. Null si no tiene precio de un solo pago */
export async function fetchProductPrice(
  cloud: SupabaseClient,
  productId: string,
): Promise<number | null> {
  try {
    const reply = await cloud
      .from('current_product_prices')
      .select('amount_mxn')
      .eq('product_id', productId)
      .eq('billing', 'one_time')
      .maybeSingle();
    if (reply.error || reply.data === null) return null;
    const parsed = OfferRowSchema.safeParse(reply.data);
    return parsed.success ? parsed.data.amount_mxn : null;
  } catch {
    return null;
  }
}
