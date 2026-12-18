// Capa de datos de la bitácora global del administrador (contrato en types.ts). La función de la base pide sesión, rol
// admin y dispositivo activo por dentro, regresa alias y nunca correos (migración 20270121000005_admin_settings_panel.sql).
// Aquí solo se llama, se valida con zod y se traducen sus errores. Nada lanza. Si el servidor todavía no tiene la
// función, la falla es unavailable
import { z } from 'zod';
import type { CourseAdminCloud, Page } from '@/data/admin/courses/courseAdminApi';
import {
  ACTION_GROUPS,
  type ActionGroup,
  type ActionLogEntry,
  type ActionLogFilters,
  type ActionLogResult,
  type ActionSource,
} from './types';

export const ACTION_LOG_PAGE_SIZE = 25;

const RowSchema = z.object({
  at: z.string().min(10),
  source: z.string(),
  action: z.string(),
  action_group: z.string(),
  actor_alias: z.string().nullable(),
  actor_role: z.string().nullable(),
  target_alias: z.string().nullable(),
  target_label: z.string().nullable(),
  target_id: z.string().nullable(),
  detail: z.record(z.string(), z.unknown()).nullable(),
  total: z.coerce.number().int().nonnegative(),
});

interface RpcError {
  code?: string | undefined;
  message?: string | undefined;
}

// PostgREST no encuentra la función (PGRST202) o la base dice que no existe (42883). La migración no se ha aplicado
const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

function failureOf(error: RpcError): ActionLogResult<never> {
  if (error.code && MISSING_FUNCTION_CODES.has(error.code)) {
    return { ok: false, reason: 'unavailable' };
  }
  if (error.code === '42501') return { ok: false, reason: 'not_admin' };
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  if (error.code === '22023') {
    return error.message
      ? { ok: false, reason: 'invalid', message: error.message }
      : { ok: false, reason: 'invalid' };
  }
  if (!error.code) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'unknown' };
}

const filled = (value: string): string | null => {
  const clean = value.trim();
  return clean === '' ? null : clean;
};

// Un tipo o un origen que esta versión no conoce no rompe la lista. Cae en lo general
const groupOf = (raw: string): ActionGroup =>
  (ACTION_GROUPS as readonly string[]).includes(raw) ? (raw as ActionGroup) : 'other';
const sourceOf = (raw: string): ActionSource =>
  raw === 'role' || raw === 'promoter' ? raw : 'panel';

/** Las acciones del admin y de los instructores, de la más reciente a la más antigua. La base topa en 100 por llamada */
export async function list(
  cloud: CourseAdminCloud,
  filters: ActionLogFilters,
  page: { limit: number; offset: number },
): Promise<ActionLogResult<Page<ActionLogEntry>>> {
  try {
    const reply = await cloud.rpc('admin_action_log', {
      p_group: filters.group,
      p_from: filled(filters.from),
      p_to: filled(filters.to),
      p_limit: page.limit,
      p_offset: page.offset,
    });
    if (reply.error) return failureOf(reply.error);
    const parsed = z.array(RowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'unknown' };
    const rows = parsed.data.map((row): ActionLogEntry => ({
      at: row.at,
      source: sourceOf(row.source),
      action: row.action,
      group: groupOf(row.action_group),
      actorAlias: row.actor_alias,
      actorRole: row.actor_role,
      targetAlias: row.target_alias,
      targetLabel: row.target_label,
      targetId: row.target_id,
      detail: row.detail ?? {},
    }));
    return { ok: true, value: { rows, total: parsed.data[0]?.total ?? 0 } };
  } catch {
    return { ok: false, reason: 'network' };
  }
}
