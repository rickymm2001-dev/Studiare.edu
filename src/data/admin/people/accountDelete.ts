// Eliminar una cuenta desde Personas (lo pidió Ricardo el 17 de diciembre de 2026). admin_user_delete_check dice antes
// de confirmar si se puede, y admin_delete_user la borra con los mismos pasos que cuando alguien elimina la suya. Los
// candados viven en el servidor, aquí solo se traducen sus motivos. Una cuenta con compras pagadas no se elimina desde
// el panel, para no perder el registro de ventas. Nada lanza. Ni el correo ni el nombre viajan, solo el id de la cuenta
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { PeopleFailure, PeopleResult } from './peopleApi';

export interface DeleteCheck {
  /** Por qué no se puede eliminar, o null si se puede */
  blocker: PeopleFailure | null;
}

/** El hint con el que el servidor dice por qué no, en la razón que muestra la pantalla */
const BLOCKERS: Readonly<Record<string, PeopleFailure>> = {
  account_missing: 'account_missing',
  self: 'delete_self',
  owner: 'delete_owner',
  admin_needs_owner: 'delete_admin_needs_owner',
  has_subjects: 'instructor_has_subjects',
  active_subscription: 'delete_active_subscription',
  has_paid_orders: 'delete_has_paid_orders',
  has_open_order: 'delete_has_open_order',
  has_commission_balance: 'delete_has_commission_balance',
};

const CheckSchema = z.object({ blocker: z.string().nullable() });

interface RpcError {
  code?: string | undefined;
  hint?: string | undefined;
}

/** PostgREST no encuentra la función, o la base dice que no existe. La migración que la trae se aplica después */
const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

function failureOf(error: RpcError): PeopleResult<never> {
  const fail = (reason: PeopleFailure): PeopleResult<never> => ({ ok: false, reason });
  if (error.code && MISSING_FUNCTION_CODES.has(error.code)) return fail('delete_unavailable');
  if (error.code === '22023') return fail(BLOCKERS[error.hint ?? ''] ?? 'invalid');
  if (error.code === '42501') return fail('not_admin');
  if (error.code === '28000') return fail('no_session');
  // Una fila que no se puede quedar sin su cuenta, como las revisiones de un médico de la otra versión
  if (error.code === '23503') return fail('delete_has_records');
  return fail(error.code ? 'unknown' : 'network');
}

export async function readDeleteCheck(
  cloud: Pick<SupabaseClient, 'rpc'>,
  userId: string,
): Promise<PeopleResult<DeleteCheck>> {
  try {
    const reply = await cloud.rpc('admin_user_delete_check', { p_user: userId });
    if (reply.error) return failureOf(reply.error);
    const parsed = CheckSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'unknown' };
    const { blocker } = parsed.data;
    return {
      ok: true,
      // Un motivo que esta versión no conoce también frena
      value: { blocker: blocker === null ? null : (BLOCKERS[blocker] ?? 'invalid') },
    };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export async function deleteAccount(
  cloud: Pick<SupabaseClient, 'rpc'>,
  userId: string,
): Promise<PeopleResult<true>> {
  try {
    const reply = await cloud.rpc('admin_delete_user', { p_user: userId });
    return reply.error ? failureOf(reply.error) : { ok: true, value: true };
  } catch {
    return { ok: false, reason: 'network' };
  }
}
