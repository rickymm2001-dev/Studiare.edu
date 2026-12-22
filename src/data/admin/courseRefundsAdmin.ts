// Devoluciones de cursos, lado del admin (B2). Las funciones de la base revisan por dentro que sea admin y use su
// dispositivo activo. El dinero solo lo mueve la función course-refund, que pide el reembolso a Stripe con el
// token del admin. Aquí solo se llaman, se validan y se traducen los errores. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { functionErrorBody } from '@/data/payments/functionError';
import { DbTimestampSchema } from '@/data/schemas/catalog';

export type AdminRefundFailure = 'unauthorized' | 'forbidden' | 'invalid' | 'failed';
export type AdminRefundResult<T> =
  { ok: true; value: T } | { ok: false; reason: AdminRefundFailure };

type Cloud = Pick<SupabaseClient, 'rpc'>;

function failure(error: unknown): AdminRefundFailure {
  const { code, status } = (error ?? {}) as { code?: string; status?: number };
  if (code === '28000' || status === 401 || code === 'PGRST301') return 'unauthorized';
  if (code === '42501') return 'forbidden';
  if (code === '22023') return 'invalid';
  return 'failed';
}

async function call<T>(
  cloud: Cloud,
  name: string,
  args: Record<string, unknown> | undefined,
  schema: z.ZodType<T>,
): Promise<AdminRefundResult<T>> {
  try {
    const reply = await cloud.rpc(name, args);
    if (reply.error) return { ok: false, reason: failure(reply.error) };
    const parsed = schema.safeParse(reply.data ?? null);
    return parsed.success ? { ok: true, value: parsed.data } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

const num = z.coerce.number();

// ===================================================================== Solicitudes

const QueueRowSchema = z
  .object({
    request_id: z.uuid(),
    order_id: z.uuid(),
    status: z.string(),
    student_alias: z.string().nullable(),
    student_email: z.string().nullable(),
    title: z.string().nullable(),
    method: z.string().nullable(),
    charged_mxn: num,
    paid_at: DbTimestampSchema,
    requested_at: DbTimestampSchema,
    request_reason: z.string(),
    is_exception: z.boolean(),
    manual_review: z.boolean(),
    review_reasons: z.array(z.string()).nullable(),
    payout: z.string().nullable(),
    resolution_note: z.string().nullable(),
    resolved_at: DbTimestampSchema.nullable(),
    stripe_refund_id: z.string().nullable(),
    transfer_reference: z.string().nullable(),
    attempts: num,
    order_status: z.string(),
    days_since_paid: num.nullable(),
    watched_percent_at_request: num.nullable(),
    current_watched_percent: num.nullable(),
    files_downloaded: num,
    current_eligible: z.boolean().nullable(),
    current_reason: z.string().nullable(),
    stale: z.boolean().nullish(),
    refunding_since: DbTimestampSchema.nullish(),
  })
  .transform((row) => ({
    requestId: row.request_id,
    orderId: row.order_id,
    status: row.status,
    studentAlias: row.student_alias,
    studentEmail: row.student_email,
    title: row.title,
    method: row.method,
    chargedMxn: row.charged_mxn,
    paidAt: row.paid_at,
    requestedAt: row.requested_at,
    requestReason: row.request_reason,
    isException: row.is_exception,
    manualReview: row.manual_review,
    reviewReasons: row.review_reasons ?? [],
    payout: row.payout,
    resolutionNote: row.resolution_note,
    resolvedAt: row.resolved_at,
    stripeRefundId: row.stripe_refund_id,
    transferReference: row.transfer_reference,
    attempts: row.attempts,
    orderStatus: row.order_status,
    daysSincePaid: row.days_since_paid,
    watchedPercentAtRequest: row.watched_percent_at_request,
    currentWatchedPercent: row.current_watched_percent,
    filesDownloaded: row.files_downloaded,
    currentEligible: row.current_eligible,
    currentReason: row.current_reason,
    stale: row.stale === true,
    refundingSince: row.refunding_since ?? null,
  }));
export type RefundQueueRow = z.output<typeof QueueRowSchema>;

export const loadRefundQueue = (cloud: Cloud) =>
  call(cloud, 'admin_course_refund_queue', undefined, z.array(QueueRowSchema));

const OkSchema = z.looseObject({ ok: z.boolean(), reason: z.string().optional() });
export type RefundAction = z.infer<typeof OkSchema>;

/** Aprobar o rechazar. Aprobar no quita ningún acceso, eso lo hace la confirmación de Stripe */
export const resolveRefund = (
  cloud: Cloud,
  requestId: string,
  decision: 'approve' | 'reject',
  note: string,
) =>
  call(
    cloud,
    'admin_resolve_course_refund',
    { p_request: requestId, p_decision: decision, p_note: note },
    OkSchema,
  );

/** Reabre una solicitud rechazada, con una nota. Solo el admin. Queda en la bitácora */
export const reopenRefund = (cloud: Cloud, requestId: string, note: string) =>
  call(cloud, 'admin_reopen_course_refund', { p_request: requestId, p_note: note }, OkSchema);

/** Pasa a transferencia a mano una solicitud cuando Stripe falla siempre. Solo sin reembolso vivo y con nota */
export const divertRefundToTransfer = (cloud: Cloud, requestId: string, note: string) =>
  call(
    cloud,
    'admin_divert_course_refund_to_transfer',
    { p_request: requestId, p_note: note },
    OkSchema,
  );

/** Abre una solicitud fuera de regla (excepción). Pide un motivo escrito */
export const openRefundException = (cloud: Cloud, orderId: string, note: string) =>
  call(cloud, 'admin_open_course_refund', { p_order: orderId, p_note: note }, OkSchema);

/** Registra la transferencia hecha a mano (OXXO) y entonces se quita el acceso */
export const completeRefundTransfer = (cloud: Cloud, requestId: string, reference: string) =>
  call(
    cloud,
    'admin_complete_course_refund_transfer',
    { p_request: requestId, p_reference: reference },
    OkSchema,
  );

const OrderRowSchema = z
  .object({
    order_id: z.uuid(),
    title: z.string().nullable(),
    charged_mxn: num,
    paid_at: DbTimestampSchema,
    order_status: z.string(),
    has_request: z.boolean(),
  })
  .transform((row) => ({
    orderId: row.order_id,
    title: row.title,
    chargedMxn: row.charged_mxn,
    paidAt: row.paid_at,
    orderStatus: row.order_status,
    hasRequest: row.has_request,
  }));
export type FoundOrder = z.output<typeof OrderRowSchema>;

export const findCourseOrders = (cloud: Cloud, email: string) =>
  call(cloud, 'admin_find_course_orders', { p_email: email }, z.array(OrderRowSchema));

// ===================================================================== Dinero fuera de lugar

/** Lo que trae la lista de antes (admin_money_incidents, 20261221000001). Sin lo comprado, la pasarela ni la cuenta */
const LegacyIncidentRowSchema = z.object({
  incident_id: num,
  order_id: z.uuid().nullable(),
  kind: z.string(),
  payment_intent: z.string().nullable(),
  amount_cents: num.nullable(),
  student_alias: z.string().nullable(),
  created_at: DbTimestampSchema,
});

/** La lista nueva (admin_money_attention, 20270122000002), con qué se compró, con qué se cobró y de quién es */
const AttentionRowSchema = LegacyIncidentRowSchema.extend({
  expected_cents: num.nullish(),
  title: z.string().nullish(),
  items: num.nullish(),
  provider: z.string().nullish(),
  order_status: z.string().nullish(),
  user_id: z.uuid().nullish(),
  student_email: z.string().nullish(),
});

export interface MoneyIncident {
  incidentId: number;
  orderId: string | null;
  kind: string;
  paymentIntent: string | null;
  /** Lo que entró, en centavos */
  amountCents: number | null;
  /** Lo que la compra esperaba, solo en un pago con otro monto */
  expectedCents: number | null;
  studentAlias: string | null;
  studentEmail: string | null;
  userId: string | null;
  createdAt: string;
  /** Lo comprado. En una compra del carrito, su primer producto */
  title: string | null;
  /** Cuántos productos lleva la compra */
  items: number | null;
  /** stripe o mercadopago. null si el servidor todavía no lo dice */
  provider: string | null;
  orderStatus: string | null;
  /**
   * El servidor ya tiene las acciones nuevas (dar el acceso y cerrar como devuelto por fuera). false mientras la
   * migración 20270122000002 no esté aplicada, y entonces solo se ofrece lo de antes
   */
  extended: boolean;
}

function toIncident(row: z.output<typeof AttentionRowSchema>, extended: boolean): MoneyIncident {
  return {
    incidentId: row.incident_id,
    orderId: row.order_id,
    kind: row.kind,
    paymentIntent: row.payment_intent,
    amountCents: row.amount_cents,
    expectedCents: row.expected_cents ?? null,
    studentAlias: row.student_alias,
    studentEmail: row.student_email ?? null,
    userId: row.user_id ?? null,
    createdAt: row.created_at,
    title: row.title ?? null,
    items: row.items ?? null,
    provider: row.provider ?? null,
    orderStatus: row.order_status ?? null,
    extended,
  };
}

/** PostgREST no encontró la función (PGRST202) o Postgres no la tiene (42883). La migración nueva no está aplicada */
const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

/**
 * Los cobros por revisar. Pide la lista nueva, que trae también los pagos con otro monto y los que ya eran de otra
 * compra. Si el servidor todavía no la tiene, cae a la de antes, con sus dos tipos y sin los datos nuevos
 */
export async function loadMoneyIncidents(
  cloud: Cloud,
): Promise<AdminRefundResult<MoneyIncident[]>> {
  try {
    const reply = await cloud.rpc('admin_money_attention');
    if (!reply.error) {
      const parsed = z.array(AttentionRowSchema).safeParse(reply.data ?? null);
      return parsed.success
        ? { ok: true, value: parsed.data.map((row) => toIncident(row, true)) }
        : { ok: false, reason: 'failed' };
    }
    const { code } = reply.error as { code?: string };
    if (code === undefined || !MISSING_FUNCTION_CODES.has(code)) {
      return { ok: false, reason: failure(reply.error) };
    }
  } catch {
    return { ok: false, reason: 'failed' };
  }
  const legacy = await call(
    cloud,
    'admin_money_incidents',
    undefined,
    z.array(LegacyIncidentRowSchema),
  );
  return legacy.ok
    ? { ok: true, value: legacy.value.map((row) => toIncident(row, false)) }
    : legacy;
}

/** Descartar un incidente que ya se resolvió fuera del panel. Pide motivo */
export const dismissMoneyIncident = (cloud: Cloud, incidentId: number, note: string) =>
  call(cloud, 'admin_resolve_money_incident', { p_incident: incidentId, p_note: note }, OkSchema);

/**
 * Da a mano el acceso de la compra de un cobro por revisar y lo cierra con la nota. No marca la compra pagada ni toca
 * comisiones. Con ok falso trae reason (order_paid, order_reversed, not_a_course, not_published y demás)
 */
export const grantIncidentAccess = (cloud: Cloud, incidentId: number, note: string) =>
  call(cloud, 'admin_grant_incident_access', { p_incident: incidentId, p_note: note }, OkSchema);

/** Cierra un cobro que ya se devolvió fuera de Studiare (transferencia o el panel de la pasarela). No mueve dinero */
export const closeIncidentByTransfer = (cloud: Cloud, incidentId: number, note: string) =>
  call(
    cloud,
    'admin_close_money_incident_by_transfer',
    { p_incident: incidentId, p_note: note },
    OkSchema,
  );

// ===================================================================== Devolver el dinero (course-refund)

export type SendRefundResult =
  | { ok: true; status: 'submitted' | 'already_refunded' | 'transfer' }
  | { ok: false; reason: AdminRefundFailure | 'conflict' | 'not_configured' | 'rate_limited' };

const SendReplySchema = z.object({ status: z.enum(['submitted', 'already_refunded', 'transfer']) });

/** Pide a la función course-refund el reembolso total de una solicitud aprobada o de un incidente */
export async function sendCourseRefund(
  cloud: Pick<SupabaseClient, 'functions'>,
  target: { requestId: string } | { incidentId: number },
): Promise<SendRefundResult> {
  try {
    const reply = await cloud.functions.invoke<unknown>('course-refund', { body: target });
    if (reply.error) {
      const body = await functionErrorBody(reply.error);
      const code = typeof body?.error === 'string' ? body.error : null;
      if (code === 'unauthorized' || code === 'forbidden' || code === 'invalid') {
        return { ok: false, reason: code };
      }
      if (code === 'conflict' || code === 'not_configured' || code === 'rate_limited') {
        return { ok: false, reason: code };
      }
      return { ok: false, reason: 'failed' };
    }
    const parsed = SendReplySchema.safeParse(reply.data);
    return parsed.success
      ? { ok: true, status: parsed.data.status }
      : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
