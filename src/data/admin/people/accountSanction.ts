// Sancionar una cuenta que grabó o repartió contenido, desde Personas (20270121000001_account_sanctions.sql).
// admin_user_sanction_state dice si la cuenta está suspendida y si se puede suspender, admin_suspend_user y
// admin_unsuspend_user la suspenden y le levantan la suspensión, y admin_revoke_purchased_access quita un acceso de
// compra sin devolver el dinero. Los candados viven en el servidor, aquí solo se traducen sus motivos. Nada lanza.
// Ni el correo ni el nombre viajan, solo el id de la cuenta o del acceso y el motivo que escribe el administrador
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { PeopleFailure, PeopleResult } from './peopleApi';

export const SANCTION_REASON_MIN = 3;
export const SANCTION_REASON_MAX = 300;

export interface AccountSuspension {
  reason: string;
  suspendedAt: string;
  /** admin es la que puso alguien del equipo. sanctioned_signup, la cuenta nueva de un correo sancionado */
  origin: 'admin' | 'sanctioned_signup';
}

export interface SanctionState {
  /** La suspensión vigente, o null si la cuenta no está suspendida */
  suspension: AccountSuspension | null;
  /** Por qué no se puede suspender, o null si se puede. Con una suspensión vigente no se mira */
  blocker: PeopleFailure | null;
  /** Cuántas veces se ha suspendido la cuenta, contando la vigente */
  times: number;
  /** El ajuste sanction_policy deja quitar un acceso de compra sin devolución. Nace apagado */
  purchaseRevokeEnabled: boolean;
}

/** El hint con el que el servidor dice por qué no, en la razón que muestra la pantalla */
const HINTS: Readonly<Record<string, PeopleFailure>> = {
  account_missing: 'account_missing',
  self: 'suspend_self',
  staff: 'suspend_staff',
  already_suspended: 'suspend_already',
  active_subscription: 'suspend_active_subscription',
  reason: 'sanction_reason',
  sanction_revoke_disabled: 'sanction_revoke_disabled',
  not_purchase: 'sanction_not_purchase',
  grant_missing: 'sanction_grant_missing',
};

const StateSchema = z.object({
  suspension: z
    .object({
      reason: z.string(),
      suspended_at: z.string(),
      origin: z.enum(['admin', 'sanctioned_signup']),
    })
    .nullable(),
  blocker: z.string().nullable(),
  times: z.number().int().nonnegative(),
  purchase_revoke_enabled: z.boolean(),
});

interface RpcError {
  code?: string | undefined;
  hint?: string | undefined;
}

/** PostgREST no encuentra la función, o la base dice que no existe. La migración que la trae se aplica después */
const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

function failureOf(error: RpcError): PeopleResult<never> {
  const fail = (reason: PeopleFailure): PeopleResult<never> => ({ ok: false, reason });
  if (error.code && MISSING_FUNCTION_CODES.has(error.code)) return fail('sanction_unavailable');
  if (error.code === '22023') return fail(HINTS[error.hint ?? ''] ?? 'invalid');
  if (error.code === '42501') return fail('not_admin');
  if (error.code === '28000') return fail('no_session');
  return fail(error.code ? 'unknown' : 'network');
}

export async function readSanctionState(
  cloud: Pick<SupabaseClient, 'rpc'>,
  userId: string,
): Promise<PeopleResult<SanctionState>> {
  try {
    const reply = await cloud.rpc('admin_user_sanction_state', { p_user: userId });
    if (reply.error) return failureOf(reply.error);
    const parsed = StateSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'unknown' };
    const { suspension, blocker, times, purchase_revoke_enabled: enabled } = parsed.data;
    return {
      ok: true,
      value: {
        suspension:
          suspension === null
            ? null
            : {
                reason: suspension.reason,
                suspendedAt: suspension.suspended_at,
                origin: suspension.origin,
              },
        // Un motivo que esta versión no conoce también frena
        blocker: blocker === null ? null : (HINTS[blocker] ?? 'invalid'),
        times,
        purchaseRevokeEnabled: enabled,
      },
    };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export async function suspendAccount(
  cloud: Pick<SupabaseClient, 'rpc'>,
  userId: string,
  reason: string,
): Promise<PeopleResult<true>> {
  try {
    const reply = await cloud.rpc('admin_suspend_user', { p_user: userId, p_reason: reason });
    return reply.error ? failureOf(reply.error) : { ok: true, value: true };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** true si se levantó, false si la cuenta ya no estaba suspendida */
export async function unsuspendAccount(
  cloud: Pick<SupabaseClient, 'rpc'>,
  userId: string,
  note: string | null,
): Promise<PeopleResult<boolean>> {
  try {
    const reply = await cloud.rpc('admin_unsuspend_user', { p_user: userId, p_note: note });
    if (reply.error) return failureOf(reply.error);
    return typeof reply.data === 'boolean'
      ? { ok: true, value: reply.data }
      : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** true si se quitó, false si el acceso ya estaba quitado. La orden sigue pagada y no se devuelve nada */
export async function revokePurchasedAccess(
  cloud: Pick<SupabaseClient, 'rpc'>,
  grantId: string,
  reason: string,
): Promise<PeopleResult<boolean>> {
  try {
    const reply = await cloud.rpc('admin_revoke_purchased_access', {
      p_grant: grantId,
      p_reason: reason,
    });
    if (reply.error) return failureOf(reply.error);
    return typeof reply.data === 'boolean'
      ? { ok: true, value: reply.data }
      : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}
