// Capa de datos de las funciones y las reglas del administrador (contrato en types.ts). Las dos escrituras son funciones
// de la base que piden sesión, rol admin y dispositivo activo por dentro, aceptan solo una lista cerrada y dejan su renglón
// en la bitácora (migración 20270121000005_admin_settings_panel.sql). Aquí solo se llaman, se validan con zod y se
// traducen sus errores. Nada lanza. Si el servidor todavía no tiene la función, la falla es unavailable
import { z } from 'zod';
import { StoredFlagsSchema, type StoredFlags } from '@/config/featureFlags';
import type { CourseAdminCloud, CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { ruleFields, ruleValueProblem, type RuleKey } from './rules';
import type { RulePatch, SettingsResult, SettingValues } from './types';

export const FLAGS_SETTING_KEY = 'feature_flags';

interface RpcError {
  code?: string | undefined;
  message?: string | undefined;
}

// PostgREST no encuentra la función (PGRST202) o la base dice que no existe (42883). La migración no se ha aplicado
const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

function failureOf(error: RpcError): CourseAdminResult<never> {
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

/** La falla de una escritura. Solo ahí puede faltar la función en el servidor */
function writeFailureOf(error: RpcError): SettingsResult<never> {
  return error.code && MISSING_FUNCTION_CODES.has(error.code)
    ? { ok: false, reason: 'unavailable' }
    : failureOf(error);
}

const RowsSchema = z.array(z.object({ key: z.string(), value: z.unknown() }));
const ObjectSchema = z.record(z.string(), z.unknown());

/** El valor guardado de cada clave. Las que la base no tiene vienen en null */
export async function readSettings(
  cloud: CourseAdminCloud,
  keys: readonly string[],
): Promise<CourseAdminResult<SettingValues>> {
  try {
    const reply = await cloud
      .from('platform_settings')
      .select('key, value')
      .in('key', [...keys]);
    if (reply.error) return failureOf(reply.error);
    const parsed = RowsSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'unknown' };
    const value: SettingValues = Object.fromEntries(keys.map((key) => [key, null]));
    for (const row of parsed.data) value[row.key] = row.value ?? null;
    return { ok: true, value };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Las banderas guardadas en el servidor. null es que no hay ninguna. Un valor que no se entiende cuenta como no leído */
export async function readFlags(
  cloud: CourseAdminCloud,
): Promise<CourseAdminResult<StoredFlags | null>> {
  const found = await readSettings(cloud, [FLAGS_SETTING_KEY]);
  if (!found.ok) return found;
  const raw = found.value[FLAGS_SETTING_KEY];
  if (raw === null || raw === undefined) return { ok: true, value: null };
  const parsed = StoredFlagsSchema.safeParse(raw);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, reason: 'unknown' };
}

/** Prende o apaga una bandera de la lista del panel. La base rechaza cualquier otra con 22023 */
export async function setFlag(
  cloud: CourseAdminCloud,
  flag: string,
  enabled: boolean,
): Promise<SettingsResult<StoredFlags>> {
  try {
    const reply = await cloud.rpc('admin_set_feature_flag', { p_flag: flag, p_enabled: enabled });
    if (reply.error) return writeFailureOf(reply.error);
    const parsed = StoredFlagsSchema.safeParse(reply.data);
    return parsed.success ? { ok: true, value: parsed.data } : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/**
 * Cambia campos de una regla. Viajan solo los campos que cambian. Un campo que no es de la regla o un valor fuera de su
 * rango no sale de aquí, y la base lo revisa otra vez
 */
export async function updateSetting(
  cloud: CourseAdminCloud,
  key: RuleKey,
  patch: RulePatch,
): Promise<SettingsResult<Record<string, unknown>>> {
  const fields = ruleFields(key);
  const names = Object.keys(patch);
  if (names.length === 0) return { ok: false, reason: 'invalid' };
  for (const name of names) {
    const field = fields[name];
    if (!field || ruleValueProblem(field, patch[name]) !== null)
      return { ok: false, reason: 'invalid' };
  }
  try {
    const reply = await cloud.rpc('admin_update_setting', { p_key: key, p_patch: patch });
    if (reply.error) return writeFailureOf(reply.error);
    const parsed = ObjectSchema.safeParse(reply.data);
    return parsed.success ? { ok: true, value: parsed.data } : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}
