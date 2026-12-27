// Registro anticipado, lado del admin (migración 20270101000001_course_waitlist.sql). Las tres funciones pasan por
// course_admin_gate, así que piden sesión, rol admin o dueño y dispositivo activo por dentro. Los renglones traen
// nombre y correo de personas, y no se guardan ni se mandan a ninguna parte salvo al archivo CSV que baja el
// admin. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import { entryOrigin, type SurveyOrigin } from './surveyOrigin';
import {
  WAITLIST_INTERESTS,
  WAITLIST_SPECIALTIES,
  WAITLIST_STAGES,
  type WaitlistInterest,
  type WaitlistSpecialty,
  type WaitlistStage,
} from './waitlist';

export type WaitlistAdminCloud = Pick<SupabaseClient, 'rpc'>;

export type WaitlistAdminFailure = 'not_admin' | 'no_session' | 'network' | 'unknown';
export type WaitlistAdminResult<T> =
  { ok: true; value: T } | { ok: false; reason: WaitlistAdminFailure };

/** Filas por página en pantalla. La función de la base topa en 200 */
export const WAITLIST_ADMIN_PAGE_SIZE = 25;
/** Filas por petición al armar el CSV */
export const WAITLIST_EXPORT_PAGE_SIZE = 200;

function failure(error: { code?: string | undefined }): {
  ok: false;
  reason: WaitlistAdminFailure;
} {
  if (error.code === '42501') return { ok: false, reason: 'not_admin' };
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  if (!error.code) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'unknown' };
}

const RowSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  email: z.string(),
  interest: z.enum(WAITLIST_INTERESTS),
  interest_other: z.string().nullable(),
  stage: z.enum(WAITLIST_STAGES).nullable(),
  semester: z.int().nullish(),
  university: z.string().nullish(),
  specialty: z.enum(WAITLIST_SPECIALTIES).nullish(),
  specialty_other: z.string().nullish(),
  referral_code: z.string().nullable(),
  discount_pct: z.int(),
  discount_days: z.int(),
  created_at: DbTimestampSchema,
});

export interface WaitlistEntry {
  id: string;
  slug: string;
  name: string;
  email: string;
  interest: WaitlistInterest;
  interestOther: string | null;
  stage: WaitlistStage | null;
  semester: number | null;
  university: string | null;
  specialty: WaitlistSpecialty | null;
  specialtyOther: string | null;
  referralCode: string | null;
  discountPct: number;
  discountDays: number;
  createdAt: string;
  /** La encuesta de exalumnos de la que llegó, o null (src/data/waitlist/surveyOrigin.ts) */
  origin: SurveyOrigin | null;
}

const OriginRowSchema = z.object({ id: z.uuid(), source: z.string() });

/** La base todavía sin admin_waitlist_origins (antes de 20270212000001) */
const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

/**
 * De qué encuesta viene cada registro de la página (admin_waitlist_origins, 20270212000001). Si la base todavía no la
 * tiene, queda vacío y se lee la nota de antes. Cualquier otro error es una falla de la página entera, porque con la
 * migración aplicada la nota ya no está y la columna saldría vacía sin aviso
 */
async function loadOrigins(
  cloud: WaitlistAdminCloud,
  ids: string[],
): Promise<Map<string, string> | { ok: false; reason: WaitlistAdminFailure }> {
  if (ids.length === 0) return new Map();
  const reply = await cloud.rpc('admin_waitlist_origins', { p_ids: ids });
  if (reply.error) {
    return MISSING_FUNCTION_CODES.has(reply.error.code) ? new Map() : failure(reply.error);
  }
  const parsed = z.array(OriginRowSchema).safeParse(reply.data ?? []);
  if (!parsed.success) return { ok: false, reason: 'unknown' };
  return new Map(parsed.data.map((row) => [row.id, row.source]));
}

export async function listWaitlist(
  cloud: WaitlistAdminCloud,
  slug: string | null,
  page: number,
  pageSize: number = WAITLIST_ADMIN_PAGE_SIZE,
): Promise<WaitlistAdminResult<WaitlistEntry[]>> {
  try {
    const reply = await cloud.rpc('admin_list_waitlist', {
      p_slug: slug,
      p_limit: pageSize,
      p_offset: page * pageSize,
    });
    if (reply.error) return failure(reply.error);
    const parsed = z.array(RowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'unknown' };
    const sources = await loadOrigins(
      cloud,
      parsed.data.map((row) => row.id),
    );
    if (!(sources instanceof Map)) return sources;
    return {
      ok: true,
      value: parsed.data.map((row) => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        email: row.email,
        interest: row.interest,
        interestOther: row.interest_other,
        stage: row.stage,
        semester: row.semester ?? null,
        university: row.university ?? null,
        specialty: row.specialty ?? null,
        specialtyOther: row.specialty_other ?? null,
        referralCode: row.referral_code,
        discountPct: row.discount_pct,
        discountDays: row.discount_days,
        createdAt: row.created_at,
        origin: entryOrigin(sources.get(row.id), row.interest, row.interest_other),
      })),
    };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

const CountsSchema = z.object({
  total: z.coerce.number().int().min(0),
  byInterest: z.record(z.string(), z.coerce.number().int()),
  byStage: z.record(z.string(), z.coerce.number().int()),
});

export interface WaitlistCounts {
  total: number;
  byInterest: Record<string, number>;
  /** Con la clave none para quien no dijo su etapa */
  byStage: Record<string, number>;
}

export async function loadWaitlistCounts(
  cloud: WaitlistAdminCloud,
  slug: string | null,
): Promise<WaitlistAdminResult<WaitlistCounts>> {
  try {
    const reply = await cloud.rpc('admin_waitlist_counts', { p_slug: slug });
    if (reply.error) return failure(reply.error);
    const parsed = CountsSchema.safeParse(reply.data);
    return parsed.success ? { ok: true, value: parsed.data } : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export async function removeWaitlistEntry(
  cloud: WaitlistAdminCloud,
  id: string,
): Promise<WaitlistAdminResult<boolean>> {
  try {
    const reply = await cloud.rpc('admin_remove_waitlist_entry', { p_id: id });
    if (reply.error) return failure(reply.error);
    return typeof reply.data === 'boolean'
      ? { ok: true, value: reply.data }
      : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Todos los registros (de un curso, o de todos con slug null), página por página, para el CSV. Se detiene si una página falla */
export async function listAllWaitlist(
  cloud: WaitlistAdminCloud,
  slug: string | null,
  maxPages = 200,
): Promise<WaitlistAdminResult<WaitlistEntry[]>> {
  const all: WaitlistEntry[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const result = await listWaitlist(cloud, slug, page, WAITLIST_EXPORT_PAGE_SIZE);
    if (!result.ok) return result;
    all.push(...result.value);
    if (result.value.length < WAITLIST_EXPORT_PAGE_SIZE) break;
  }
  return { ok: true, value: all };
}
