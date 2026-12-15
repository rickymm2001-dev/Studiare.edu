// La llamada y la traducción de fallas que comparten la tabla de personas y la ficha del instructor. Misma forma que
// courseAdminApi.ts, con las fallas de Personas. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PeopleResult } from './peopleApi';

interface RpcError {
  code?: string | undefined;
  message?: string | undefined;
}

export function peopleFailureOf(error: RpcError): PeopleResult<never> {
  if (error.code === '42501') return { ok: false, reason: 'not_admin' };
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  // 22023 lo lanzan las funciones con un texto en español que sirve para decirle al admin qué corregir
  if (error.code === '22023') {
    return error.message
      ? { ok: false, reason: 'invalid', message: error.message }
      : { ok: false, reason: 'invalid' };
  }
  // Sin código es que la petición ni llegó al servidor
  return { ok: false, reason: error.code ? 'unknown' : 'network' };
}

/** read devuelve undefined si la respuesta no tiene la forma esperada, porque null sí puede ser una respuesta */
export async function callPeople<T>(
  cloud: Pick<SupabaseClient, 'rpc'>,
  fn: string,
  args: Record<string, unknown> | undefined,
  read: (data: unknown) => T | undefined,
): Promise<PeopleResult<T>> {
  try {
    const reply = await cloud.rpc(fn, args);
    if (reply.error) return peopleFailureOf(reply.error);
    const value = read(reply.data);
    return value === undefined ? { ok: false, reason: 'unknown' } : { ok: true, value };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Corre algo con el cliente de la nube. null es que la nube no está configurada */
export async function withPeopleCloud<T>(
  getCloud: () => Promise<SupabaseClient | null>,
  run: (cloud: SupabaseClient) => Promise<PeopleResult<T>>,
): Promise<PeopleResult<T>> {
  try {
    const cloud = await getCloud();
    return cloud ? await run(cloud) : { ok: false, reason: 'network' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}
