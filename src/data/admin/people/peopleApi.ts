// Capa de datos de la pantalla Personas del administrador. Reúne los envoltorios que ya existen (usuarios,
// instructores, promotores) bajo un solo objeto con una forma de resultado y de falla, y agrega la única lectura nueva,
// la bitácora de una persona (admin_person_log, solo lectura). No repite ninguna llamada RPC. Nada lanza. Las funciones
// de la base piden sesión, admin o dueño y dispositivo activo por dentro, aquí solo se llaman y se traducen sus errores
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  listPromoters,
  revokePromoter,
  setPromoter,
  type AttributionFailure,
  type PromoterView,
} from '@/data/attribution/attribution';
import { listInstructors, setInstructorRole } from '@/data/admin/courses/courseAdminApi';
import { listCloudUsers, setCloudUserRole, type CloudUser } from '@/data/cloud/adminUsers';
import type { Role } from '@/data/schemas/common';
import type { RoleChangeDenied } from '@/engines/roles';

export type PeopleFailure =
  | 'not_admin'
  | 'no_session'
  | 'network'
  | 'invalid'
  | 'unknown'
  /** admin_person_log todavía no existe en el servidor, la migración se aplica después */
  | 'log_missing'
  | 'instructor_other_role'
  | 'instructor_has_subjects'
  | 'account_missing'
  | RoleChangeDenied;

export type PeopleResult<T> =
  { ok: true; value: T } | { ok: false; reason: PeopleFailure; message?: string };

export type Person = CloudUser;

export interface PersonSearch {
  people: Person[];
  total: number;
}

export interface PersonStanding {
  /** Cuántas materias tiene como instructor, o null si no es instructor */
  subjectCount: number | null;
  /** La fila de promotor de la cuenta, vigente o dada de baja, o null si nunca lo fue */
  promoter: PromoterView | null;
}

export interface PersonLogEntry {
  at: string;
  source: string;
  action: string;
  actorAlias: string | null;
  detail: Record<string, unknown>;
  note: string | null;
}

export const PERSON_LOG_PAGE = 50;
export const PERSON_LOG_MAX = 200;
export const SEARCH_MIN_LENGTH = 3;

export interface PeopleApi {
  /** Una página de cuentas. Sin texto son todas y role las filtra */
  search(query: string, role?: Role | null, page?: number): Promise<PeopleResult<PersonSearch>>;
  standing(userId: string): Promise<PeopleResult<PersonStanding>>;
  log(userId: string, limit: number): Promise<PeopleResult<PersonLogEntry[]>>;
  /** set_user_role. Administrador y Alumno, y el paso entre Instructor y Administrador */
  setRole(userId: string, role: 'student' | 'instructor' | 'admin'): Promise<PeopleResult<true>>;
  /** admin_set_instructor_role. De Alumno a Instructor y de vuelta */
  setInstructor(userId: string, enabled: boolean): Promise<PeopleResult<true>>;
  savePromoter(
    userId: string,
    input: { directPct: number | null; secondPct: number | null; note: string | null },
  ): Promise<PeopleResult<true>>;
  revokePromoter(userId: string, note: string | null): Promise<PeopleResult<boolean>>;
}

const fail = (reason: PeopleFailure, message?: string): PeopleResult<never> =>
  message === undefined ? { ok: false, reason } : { ok: false, reason, message };

const fromAttribution = (reason: AttributionFailure): PeopleResult<never> => fail(reason);

/** Los textos en español con los que admin_set_instructor_role rechaza un cambio, de más a menos específico */
const INSTRUCTOR_REFUSALS: readonly [RegExp, PeopleFailure][] = [
  [/otro rol/i, 'instructor_other_role'],
  [/reasigna sus materias/i, 'instructor_has_subjects'],
  [/cuenta no existe/i, 'account_missing'],
];

const LogRow = z.object({
  at: z.string(),
  source: z.string(),
  action: z.string(),
  actor_alias: z.string().nullable(),
  detail: z.record(z.string(), z.unknown()).nullable(),
  note: z.string().nullable(),
});

/** PostgREST no encuentra la función, o la base dice que no existe (42883) */
const LOG_MISSING_CODES = new Set(['PGRST202', '42883', '42P01']);

export async function readPersonLog(
  cloud: Pick<SupabaseClient, 'rpc'>,
  userId: string,
  limit: number,
): Promise<PeopleResult<PersonLogEntry[]>> {
  try {
    const reply = await cloud.rpc('admin_person_log', {
      p_user: userId,
      p_limit: Math.min(Math.max(limit, 1), PERSON_LOG_MAX),
    });
    if (reply.error) {
      const code = reply.error.code;
      if (LOG_MISSING_CODES.has(code)) return fail('log_missing');
      if (code === '42501') return fail('not_admin');
      if (code === '28000') return fail('no_session');
      return fail(code ? 'unknown' : 'network');
    }
    const parsed = z.array(LogRow).safeParse(reply.data ?? []);
    if (!parsed.success) return fail('unknown');
    return {
      ok: true,
      value: parsed.data.map((row) => ({
        at: row.at,
        source: row.source,
        action: row.action,
        actorAlias: row.actor_alias,
        detail: row.detail ?? {},
        note: row.note,
      })),
    };
  } catch {
    return fail('network');
  }
}

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createPeopleApi(getCloud: () => Promise<SupabaseClient | null>): PeopleApi {
  const withCloud = async <T>(
    run: (cloud: SupabaseClient) => Promise<PeopleResult<T>>,
  ): Promise<PeopleResult<T>> => {
    const cloud = await getCloud();
    return cloud ? run(cloud) : fail('network');
  };
  return {
    search: (query, role = null, page = 0) =>
      withCloud(async (cloud) => {
        const result = await listCloudUsers(cloud, { query, role, page });
        return result.ok
          ? { ok: true, value: { people: result.users, total: result.total } }
          : fail(result.reason);
      }),
    standing: (userId) =>
      withCloud(async (cloud) => {
        const [instructors, promoters] = await Promise.all([
          listInstructors(cloud),
          listPromoters(cloud),
        ]);
        if (!instructors.ok) return fail(instructors.reason);
        if (!promoters.ok) return fromAttribution(promoters.reason);
        const instructor = instructors.value.find((row) => row.userId === userId);
        const promoter = promoters.value.find((row) => row.userId === userId);
        return {
          ok: true,
          value: { subjectCount: instructor?.subjectCount ?? null, promoter: promoter ?? null },
        };
      }),
    log: (userId, limit) => withCloud((cloud) => readPersonLog(cloud, userId, limit)),
    setRole: (userId, role) =>
      withCloud(async (cloud) => {
        const result = await setCloudUserRole(cloud, userId, role);
        if (result.ok) return { ok: true, value: true };
        return fail(result.reason === 'has_subjects' ? 'instructor_has_subjects' : result.reason);
      }),
    setInstructor: (userId, enabled) =>
      withCloud(async (cloud) => {
        const result = await setInstructorRole(cloud, userId, enabled);
        if (result.ok) return { ok: true, value: true };
        if (result.reason === 'invalid') {
          const known = INSTRUCTOR_REFUSALS.find(([pattern]) => pattern.test(result.message ?? ''));
          return known ? fail(known[1]) : fail('invalid');
        }
        return fail(result.reason);
      }),
    savePromoter: (userId, input) =>
      withCloud(async (cloud) => {
        const result = await setPromoter(cloud, {
          userId,
          directPct: input.directPct,
          secondPct: input.secondPct,
          note: input.note,
        });
        if (result.ok) return { ok: true, value: true };
        return result.reason === 'invalid' ? fail('invalid') : fromAttribution(result.reason);
      }),
    revokePromoter: (userId, note) =>
      withCloud(async (cloud) => {
        const result = await revokePromoter(cloud, userId, note);
        return result.ok ? { ok: true, value: result.value } : fromAttribution(result.reason);
      }),
  };
}
