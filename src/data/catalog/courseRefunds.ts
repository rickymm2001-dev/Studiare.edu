// Devoluciones de cursos, lado del alumno (B2). my_course_refunds dice qué compras puede devolver y en qué va cada
// solicitud, y request_course_refund la pide. Quien decide si procede es el servidor, aquí no hay plazos ni
// porcentajes. Nada lanza. Un fallo es unauthorized (sin sesión), device (otro dispositivo es el activo) o failed
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import { classifySessionError, type SessionFailure } from './rpcError';

export const REFUND_REQUEST_STATUSES = [
  'requested',
  'approved',
  'refunding',
  'refunded',
  'rejected',
  'void',
] as const;
export type RefundRequestStatus = (typeof REFUND_REQUEST_STATUSES)[number];

/** Por qué una compra no se puede devolver (lo dice la base) */
export const REFUND_BLOCK_REASONS = [
  'not_configured',
  'not_paid',
  'disputed',
  'outside_window',
  'too_much_watched',
  'already_requested',
  'not_found',
] as const;
export type RefundBlockReason = (typeof REFUND_BLOCK_REASONS)[number];

const RowSchema = z.object({
  order_id: z.uuid(),
  title: z.string().nullable(),
  charged_mxn: z.coerce.number(),
  paid_at: DbTimestampSchema,
  order_status: z.string(),
  request_id: z.uuid().nullable(),
  request_status: z.enum(REFUND_REQUEST_STATUSES).nullable(),
  resolution_note: z.string().nullable(),
  can_request: z.boolean(),
  reason: z.string().nullable(),
  deadline_on: z.string().nullable(),
});

export interface MyCourseRefund {
  orderId: string;
  title: string | null;
  chargedMxn: number;
  paidAt: string;
  orderStatus: string;
  requestId: string | null;
  requestStatus: RefundRequestStatus | null;
  /** Solo viene cuando la solicitud se rechazó */
  resolutionNote: string | null;
  canRequest: boolean;
  /** Por qué no se puede pedir. Un valor desconocido se ve como un motivo genérico */
  reason: RefundBlockReason | null;
  deadlineOn: string | null;
}

export type MyCourseRefundsResult =
  { ok: true; refunds: MyCourseRefund[] } | { ok: false; reason: SessionFailure };

const blockReason = (value: string | null): RefundBlockReason | null =>
  REFUND_BLOCK_REASONS.find((reason) => reason === value) ?? null;

export async function loadMyCourseRefunds(cloud: SupabaseClient): Promise<MyCourseRefundsResult> {
  try {
    const reply = await cloud.rpc('my_course_refunds');
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(RowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      refunds: parsed.data.map((row) => ({
        orderId: row.order_id,
        title: row.title,
        chargedMxn: row.charged_mxn,
        paidAt: row.paid_at,
        orderStatus: row.order_status,
        requestId: row.request_id,
        requestStatus: row.request_status,
        resolutionNote: row.resolution_note,
        canRequest: row.can_request,
        reason: blockReason(row.reason),
        deadlineOn: row.deadline_on,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type RequestRefundResult =
  | { ok: true }
  | { ok: false; reason: RefundBlockReason | 'invalid_reason' | SessionFailure };

const ReplySchema = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), reason: z.string() }),
]);

/** Pide la devolución de una compra. El motivo del alumno es obligatorio */
export async function requestCourseRefund(
  cloud: SupabaseClient,
  orderId: string,
  reason: string,
): Promise<RequestRefundResult> {
  try {
    const reply = await cloud.rpc('request_course_refund', { p_order: orderId, p_reason: reason });
    if (reply.error) {
      // 22023 es un motivo vacío o demasiado largo
      if ((reply.error as { code?: string }).code === '22023') {
        return { ok: false, reason: 'invalid_reason' };
      }
      return { ok: false, reason: classifySessionError(reply.error) };
    }
    const parsed = ReplySchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    if (parsed.data.ok) return { ok: true };
    return { ok: false, reason: blockReason(parsed.data.reason) ?? 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
