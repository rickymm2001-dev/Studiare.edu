// Capa de datos del buscador de compras y del detalle de una orden (contrato en types.ts). Las dos funciones de la base
// piden sesión, rol admin y dispositivo activo por dentro (migración 20270121000003_admin_order_search.sql). Aquí solo se
// llaman, se validan con zod y se traducen sus errores. Nada lanza. El correo viaja en el cuerpo de la petición, nunca en
// la dirección. Si el servidor todavía no tiene la función, la falla es unavailable y la pantalla cae a lo de antes
import { z } from 'zod';
import type { CourseAdminCloud } from '@/data/admin/courses/courseAdminApi';
import { AccessStateSchema, OrderRowSchema } from '@/data/admin/courses/schemas';
import type {
  FoundOrder,
  OrderDetail,
  OrderSearchFilters,
  OrderSearchPage,
  OrderSearchResult,
} from './types';

const Money = z.coerce.number();
const Count = z.coerce.number().int().nonnegative();
const Stamp = z.string().min(10);

const FoundRowSchema = OrderRowSchema.extend({
  discount_mxn: Money,
  provider: z.string().nullable(),
  coupon_code: z.string().nullable(),
  checkout_id: z.uuid().nullable(),
  expires_at: Stamp.nullable(),
});

const DetailSchema = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  alias: z.string().nullable(),
  email: z.string().nullable(),
  status: OrderRowSchema.shape.status,
  method: z.string().nullable(),
  provider: z.string().nullable(),
  kind: z.string(),
  title: z.string().nullable(),
  block_title: z.string().nullable(),
  subject_title: z.string().nullable(),
  access_months: z.coerce.number().int().nullable(),
  currency: z.string(),
  list_price_mxn: Money,
  credits_applied_mxn: Money,
  discount_mxn: Money,
  charged_mxn: Money,
  coupon_code: z.string().nullable(),
  checkout_id: z.uuid().nullable(),
  checkout_items: Count.nullable(),
  // Sin coerce, porque null es que no hay carrito y no un cero
  checkout_charged_mxn: z.number().nullable(),
  checkout_session_id: z.string().nullable(),
  payment_intent_id: z.string().nullable(),
  created_at: Stamp,
  paid_at: Stamp.nullable(),
  expires_at: Stamp.nullable(),
  updated_at: Stamp.nullable(),
  incident_count: Count,
  access: z
    .object({
      id: z.uuid(),
      scope: z.string(),
      starts_at: Stamp,
      ends_at: Stamp,
      revoked_at: Stamp.nullable(),
      revoke_reason: z.string().nullable(),
      state: AccessStateSchema,
    })
    .nullable(),
  refund: z
    .object({
      status: z.string(),
      payout: z.string().nullable(),
      is_exception: z.boolean(),
      requested_at: Stamp,
      resolved_at: Stamp.nullable(),
      stripe_refund_id: z.string().nullable(),
      transfer_reference: z.string().nullable(),
      transferred_at: Stamp.nullable(),
    })
    .nullable(),
  reversal: z.object({ reason: z.string(), created_at: Stamp }).nullable(),
  dispute: z.object({ kind: z.string(), created_at: Stamp }).nullable(),
});

interface RpcError {
  code?: string | undefined;
  message?: string | undefined;
}

// PostgREST no encuentra la función (PGRST202) o la base dice que no existe (42883). La migración no se ha aplicado
const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

function failureOf(error: RpcError): OrderSearchResult<never> {
  if (error.code && MISSING_FUNCTION_CODES.has(error.code)) {
    return { ok: false, reason: 'unavailable' };
  }
  if (error.code === '42501') return { ok: false, reason: 'not_admin' };
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  // 22023 lo lanzan las funciones con un texto en español que sirve para decirle qué corregir
  if (error.code === '22023') {
    return error.message
      ? { ok: false, reason: 'invalid', message: error.message }
      : { ok: false, reason: 'invalid' };
  }
  if (!error.code) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'unknown' };
}

async function call<T>(
  cloud: CourseAdminCloud,
  fn: string,
  args: Record<string, unknown>,
  read: (data: unknown) => { value: T } | null,
): Promise<OrderSearchResult<T>> {
  try {
    const reply = await cloud.rpc(fn, args);
    if (reply.error) return failureOf(reply.error);
    const found = read(reply.data);
    return found === null ? { ok: false, reason: 'unknown' } : { ok: true, value: found.value };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

const filled = (value: string): string | null => {
  const clean = value.trim();
  return clean === '' ? null : clean;
};

/** Las compras que cumplen los filtros, de la más reciente a la más antigua. La base topa en 1000 por llamada */
export function search(
  cloud: CourseAdminCloud,
  filters: OrderSearchFilters,
  page: { limit: number; offset: number },
) {
  const args = {
    p_email: filled(filters.email),
    p_from: filled(filters.from),
    p_to: filled(filters.to),
    p_status: filters.status,
    p_method: filters.method,
    p_reference: filled(filters.reference),
    p_limit: page.limit,
    p_offset: page.offset,
  };
  return call(cloud, 'admin_search_orders', args, (data) => {
    const parsed = z.array(FoundRowSchema).safeParse(data ?? []);
    if (!parsed.success) return null;
    const rows = parsed.data.map((row): FoundOrder => ({
      id: row.id,
      userId: row.user_id,
      alias: row.alias,
      email: row.email,
      kind: row.kind,
      title: row.title,
      listPriceMxn: row.list_price_mxn,
      creditsAppliedMxn: row.credits_applied_mxn,
      discountMxn: row.discount_mxn,
      chargedMxn: row.charged_mxn,
      method: row.method,
      provider: row.provider,
      status: row.status,
      createdAt: row.created_at,
      paidAt: row.paid_at,
      expiresAt: row.expires_at,
      couponCode: row.coupon_code,
      checkoutId: row.checkout_id,
      incidentCount: row.incident_count,
    }));
    const value: OrderSearchPage = { rows, total: parsed.data[0]?.total ?? 0 };
    return { value };
  });
}

/** Una orden completa, con lo que se compró, su pasarela, su acceso y su devolución. null si no existe */
export function detail(cloud: CourseAdminCloud, orderId: string) {
  return call(cloud, 'admin_order_detail', { p_order: orderId }, (data) => {
    if (data === null || data === undefined) return { value: null as OrderDetail | null };
    const parsed = DetailSchema.safeParse(data);
    if (!parsed.success) return null;
    const row = parsed.data;
    const value: OrderDetail | null = {
      id: row.id,
      userId: row.user_id,
      alias: row.alias,
      email: row.email,
      status: row.status,
      method: row.method,
      provider: row.provider,
      kind: row.kind,
      title: row.title,
      blockTitle: row.block_title,
      subjectTitle: row.subject_title,
      accessMonths: row.access_months,
      currency: row.currency,
      listPriceMxn: row.list_price_mxn,
      creditsAppliedMxn: row.credits_applied_mxn,
      discountMxn: row.discount_mxn,
      chargedMxn: row.charged_mxn,
      couponCode: row.coupon_code,
      checkoutId: row.checkout_id,
      checkoutItems: row.checkout_items,
      checkoutChargedMxn: row.checkout_charged_mxn,
      checkoutSessionId: row.checkout_session_id,
      paymentIntentId: row.payment_intent_id,
      createdAt: row.created_at,
      paidAt: row.paid_at,
      expiresAt: row.expires_at,
      updatedAt: row.updated_at,
      incidentCount: row.incident_count,
      access: row.access
        ? {
            id: row.access.id,
            scope: row.access.scope,
            startsAt: row.access.starts_at,
            endsAt: row.access.ends_at,
            revokedAt: row.access.revoked_at,
            revokeReason: row.access.revoke_reason,
            state: row.access.state,
          }
        : null,
      refund: row.refund
        ? {
            status: row.refund.status,
            payout: row.refund.payout,
            isException: row.refund.is_exception,
            requestedAt: row.refund.requested_at,
            resolvedAt: row.refund.resolved_at,
            stripeRefundId: row.refund.stripe_refund_id,
            transferReference: row.refund.transfer_reference,
            transferredAt: row.refund.transferred_at,
          }
        : null,
      reversal: row.reversal
        ? { reason: row.reversal.reason, createdAt: row.reversal.created_at }
        : null,
      dispute: row.dispute ? { kind: row.dispute.kind, createdAt: row.dispute.created_at } : null,
    };
    return { value };
  });
}
