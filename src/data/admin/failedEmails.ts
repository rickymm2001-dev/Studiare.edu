// Los correos que la cola dio por fallidos, para el admin. La base (admin_failed_emails y admin_requeue_email, migración
// 20270122000002_admin_money_attention.sql) revisa por dentro que sea admin, nunca regresa una dirección de correo y deja
// en la bitácora cada reintento. Aquí solo se llaman, se validan y se traducen los errores. Nada lanza.
// Mientras el servidor no tenga las funciones la respuesta es unavailable, y la página no muestra la lista
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

type Cloud = Pick<SupabaseClient, 'rpc'>;

/** A quién iba. Un alumno, alguien del equipo (admin, médico o instructor) o alguien de un registro anticipado */
export type FailedEmailRecipient = 'user' | 'team' | 'waitlist';

export interface FailedEmail {
  id: string;
  kind: string;
  createdAt: string;
  attempts: number;
  /** El último error que dio el envío, ya sin direcciones de correo. null si no se guardó */
  lastError: string | null;
  recipient: FailedEmailRecipient;
  /** El alias de la cuenta cuando iba a un alumno. Nunca su correo */
  recipientAlias: string | null;
  /** Ya gastó todos sus intentos, así que no vuelve a salir solo */
  exhausted: boolean;
}

export type FailedEmailsFailure = 'unavailable' | 'forbidden' | 'failed';
export type FailedEmailsResult =
  { ok: true; rows: FailedEmail[]; total: number } | { ok: false; reason: FailedEmailsFailure };

export type RequeueEmailResult =
  | 'requeued'
  /** Ya no existe o ya no está fallido. Alguien más lo reintentó o la lista estaba vieja */
  | 'gone'
  | FailedEmailsFailure;

const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

function failure(error: unknown): FailedEmailsFailure {
  const { code } = (error ?? {}) as { code?: string };
  if (code !== undefined && MISSING_FUNCTION_CODES.has(code)) return 'unavailable';
  if (code === '42501' || code === '28000') return 'forbidden';
  return 'failed';
}

const RowSchema = z.object({
  id: z.uuid(),
  kind: z.string().min(1),
  created_at: z.string().min(1),
  attempts: z.coerce.number().int().min(0),
  last_error: z.string().nullish(),
  recipient: z.enum(['user', 'team', 'waitlist']),
  recipient_alias: z.string().nullish(),
  exhausted: z.boolean(),
  total: z.coerce.number().int().min(0),
});

/** Los correos fallidos, del más nuevo al más viejo. total es cuántos hay en total, aunque la lista traiga menos */
export async function loadFailedEmails(cloud: Cloud, limit = 50): Promise<FailedEmailsResult> {
  try {
    const reply = await cloud.rpc('admin_failed_emails', { p_limit: limit });
    if (reply.error) return { ok: false, reason: failure(reply.error) };
    const parsed = z.array(RowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const rows = parsed.data.map((row): FailedEmail => ({
      id: row.id,
      kind: row.kind,
      createdAt: row.created_at,
      attempts: row.attempts,
      lastError: row.last_error?.trim() ? row.last_error.trim() : null,
      recipient: row.recipient,
      recipientAlias: row.recipient_alias?.trim() ? row.recipient_alias.trim() : null,
      exhausted: row.exhausted,
    }));
    return { ok: true, rows, total: parsed.data[0]?.total ?? 0 };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

const RequeueSchema = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), reason: z.string() }),
]);

/** Regresa un correo fallido a la cola, con sus intentos en cero. Sale en el siguiente envío, si el envío está prendido */
export async function requeueFailedEmail(cloud: Cloud, id: string): Promise<RequeueEmailResult> {
  try {
    const reply = await cloud.rpc('admin_requeue_email', { p_id: id });
    if (reply.error) return failure(reply.error);
    const parsed = RequeueSchema.safeParse(reply.data ?? null);
    if (!parsed.success) return 'failed';
    if (parsed.data.ok) return 'requeued';
    return parsed.data.reason === 'not_found' || parsed.data.reason === 'not_failed'
      ? 'gone'
      : 'failed';
  } catch {
    return 'failed';
  }
}
