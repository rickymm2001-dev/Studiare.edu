// Las fechas importantes del alumno que tiene la sesión (migración 20270205000001_student_dates.sql). Viven en el servidor
// para verse en todos sus equipos. Aquí se leen, se guardan y se borran con tres funciones de la base que toman la cuenta
// de la sesión, nunca de lo que mande el navegador. La validación de verdad es la de la base.
//
// Nada lanza. Si el servidor todavía no tiene la migración o tiene la bandera apagada, queda unavailable. No hay cola de sincronización. Sin conexión
// se muestra lo último que se leyó, que se guarda en este equipo por cuenta, y no se puede guardar nada
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import {
  DaySchema,
  STUDENT_DATE_LIMITS,
  StudentDateKindSchema,
  type StudentDateKind,
} from '@/data/schemas/studentDates';
import { addDays } from '@/engines/studyDay';
import { classifySessionError, type SessionFailure } from './rpcError';
import { STUDENT_DATES_KEY } from './studentDatesLocal';

export interface StudentDate {
  id: string;
  kind: StudentDateKind;
  subjectId: string | null;
  subjectTitle: string | null;
  /** AAAA-MM-DD */
  day: string;
  note: string;
  isPrivate: boolean;
}

export interface StudentDateInput {
  /** null crea una nueva */
  id: string | null;
  kind: StudentDateKind;
  subjectId: string | null;
  day: string;
  note: string;
  isPrivate: boolean;
  /** La casilla de la aceptación. Solo cuenta si hace falta (needsNameConsent) */
  acceptName: boolean;
}

/** Lo que hay en el formulario. isPrivate es null mientras el alumno no elige quién la ve */
export type StudentDateDraft = Omit<StudentDateInput, 'isPrivate' | 'acceptName'> & {
  isPrivate: boolean | null;
};

/** Los hints con los que la base dice qué corregir */
export const STUDENT_DATE_PROBLEMS = [
  'invalid_kind',
  'subject_required',
  'invalid_subject',
  'invalid_day',
  'invalid_note',
  'invalid_private',
  'notice_required',
  'consent_required',
  'duplicate',
  'too_many',
] as const;
export type StudentDateProblem = (typeof STUDENT_DATE_PROBLEMS)[number];

/** unavailable es que el servidor todavía no tiene estas funciones o las tiene apagadas, o que esta copia no tiene nube */
export type StudentDatesFailure = SessionFailure | 'unavailable';
export type StudentDatesResult =
  { ok: true; dates: StudentDate[] } | { ok: false; reason: StudentDatesFailure };

export type StudentDateSaveFailure = StudentDatesFailure | 'not_found' | 'invalid';
export type StudentDateSaveResult =
  { ok: true } | { ok: false; reason: StudentDateSaveFailure; problem?: StudentDateProblem };

export interface DateSubject {
  id: string;
  title: string;
}
export type DateSubjectsResult = { ok: true; subjects: DateSubject[] } | { ok: false };

export type StudentDatesCloud = Pick<SupabaseClient, 'rpc'>;

const RowSchema = z.object({
  id: z.uuid(),
  kind: StudentDateKindSchema,
  subject_id: z.uuid().nullable(),
  subject_title: z.string().nullable(),
  day: DaySchema,
  note: z.string(),
  is_private: z.boolean(),
});

interface RpcReplyLike {
  error: unknown;
  status?: number;
}

/**
 * PostgREST contesta 404 con PGRST202 si no encuentra la función, y Postgres 42883. Con la bandera studentDates apagada
 * en el servidor las funciones contestan 0A000
 */
function isUnavailable(reply: RpcReplyLike): boolean {
  if (typeof reply.error !== 'object' || reply.error === null) return false;
  const { code } = reply.error as { code?: unknown };
  return code === 'PGRST202' || code === '42883' || code === '0A000' || reply.status === 404;
}

function saveFailureOf(reply: RpcReplyLike): StudentDateSaveResult {
  if (isUnavailable(reply)) return { ok: false, reason: 'unavailable' };
  const { code, hint } = (reply.error ?? {}) as { code?: unknown; hint?: unknown };
  // Lo ajeno y lo que ya no existe llegan con el mismo código que otro equipo activo. El hint los distingue
  if (code === '42501' && hint === 'not_found') return { ok: false, reason: 'not_found' };
  if (code === '22023') {
    const problem = STUDENT_DATE_PROBLEMS.find((known) => known === hint);
    return { ok: false, reason: 'invalid', ...(problem ? { problem } : {}) };
  }
  return { ok: false, reason: classifySessionError(reply.error) };
}

/** Las fechas de quien tiene la sesión, por día */
export async function loadMyStudentDates(cloud: StudentDatesCloud): Promise<StudentDatesResult> {
  try {
    const reply = (await cloud.rpc('my_student_dates')) as RpcReplyLike & { data?: unknown };
    if (reply.error) {
      return {
        ok: false,
        reason: isUnavailable(reply) ? 'unavailable' : classifySessionError(reply.error),
      };
    }
    const parsed = z.array(RowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      dates: parsed.data.map((row) => ({
        id: row.id,
        kind: row.kind,
        subjectId: row.subject_id,
        subjectTitle: row.subject_title,
        day: row.day,
        note: row.note,
        isPrivate: row.is_private,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Crea o cambia una fecha */
export async function saveStudentDate(
  cloud: StudentDatesCloud,
  input: StudentDateInput,
): Promise<StudentDateSaveResult> {
  try {
    const reply = (await cloud.rpc('save_student_date', {
      p_id: input.id,
      p_kind: input.kind,
      p_subject: input.subjectId,
      p_day: input.day,
      p_note: input.note,
      p_private: input.isPrivate,
      p_accept_name: input.acceptName,
    })) as RpcReplyLike;
    return reply.error ? saveFailureOf(reply) : { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** null es que no hay aceptación vigente. Si la hay, desde cuándo */
export type NameConsentResult =
  { ok: true; acceptedAt: string | null } | { ok: false; reason: StudentDatesFailure };

/** Si el alumno aceptó que el instructor vea su nombre completo en sus fechas */
export async function loadNameConsent(cloud: StudentDatesCloud): Promise<NameConsentResult> {
  try {
    const reply = (await cloud.rpc('my_student_dates_consent')) as RpcReplyLike & {
      data?: unknown;
    };
    if (reply.error) {
      return {
        ok: false,
        reason: isUnavailable(reply) ? 'unavailable' : classifySessionError(reply.error),
      };
    }
    const parsed = z.iso
      .datetime({ offset: true })
      .nullable()
      .safeParse(reply.data ?? null);
    return parsed.success ? { ok: true, acceptedAt: parsed.data } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type NoticeAcceptedResult = { ok: true; accepted: boolean } | { ok: false };

/**
 * Si la cuenta aceptó el aviso de privacidad vigente, o uno más nuevo. Es la regla de privacy_notice_accepted. La seguridad
 * por fila deja leer solo las aceptaciones propias
 */
export async function loadNoticeAccepted(
  cloud: Pick<SupabaseClient, 'from'>,
): Promise<NoticeAcceptedResult> {
  try {
    const reply = await cloud.from('privacy_acceptances').select('notice_version');
    if (reply.error) return { ok: false };
    const parsed = z.array(z.object({ notice_version: z.string() })).safeParse(reply.data);
    if (!parsed.success) return { ok: false };
    return {
      ok: true,
      accepted: parsed.data.some(
        ({ notice_version: version }) =>
          /^\d{4}-\d{2}-\d{2}[a-z]?$/.test(version) && version >= PRIVACY_NOTICE_VERSION,
      ),
    };
  } catch {
    return { ok: false };
  }
}

/** Retira la aceptación. Desde ese momento sus fechas salen con su alias */
export async function withdrawNameConsent(
  cloud: StudentDatesCloud,
): Promise<StudentDateSaveResult> {
  try {
    const reply = (await cloud.rpc('withdraw_student_dates_consent')) as RpcReplyLike;
    return reply.error ? saveFailureOf(reply) : { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export async function deleteStudentDate(
  cloud: StudentDatesCloud,
  id: string,
): Promise<StudentDateSaveResult> {
  try {
    const reply = (await cloud.rpc('delete_student_date', { p_id: id })) as RpcReplyLike;
    return reply.error ? saveFailureOf(reply) : { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Las materias publicadas, en el orden del catálogo, para el selector del formulario */
export async function loadDateSubjects(
  cloud: Pick<SupabaseClient, 'from'>,
): Promise<DateSubjectsResult> {
  try {
    const reply = await cloud
      .from('subjects')
      .select('id, title, position')
      .eq('status', 'published');
    if (reply.error) return { ok: false };
    const parsed = z
      .array(z.object({ id: z.uuid(), title: z.string(), position: z.number() }))
      .safeParse(reply.data);
    if (!parsed.success) return { ok: false };
    return {
      ok: true,
      subjects: parsed.data
        .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title, 'es-MX'))
        .map(({ id, title }) => ({ id, title })),
    };
  } catch {
    return { ok: false };
  }
}

/** Lo que se puede avisar antes de mandar. null si se ve bien. La base vuelve a revisar todo */
export function studentDateProblem(
  input: StudentDateDraft,
  today: string,
): StudentDateProblem | null {
  if (input.subjectId === null && input.kind !== 'other') return 'subject_required';
  if (
    !DaySchema.safeParse(input.day).success ||
    input.day < addDays(today, -STUDENT_DATE_LIMITS.daysBack) ||
    input.day > addDays(today, STUDENT_DATE_LIMITS.daysAhead)
  ) {
    return 'invalid_day';
  }
  if (input.note.trim().length > STUDENT_DATE_LIMITS.noteMax) return 'invalid_note';
  if (input.isPrivate === null) return 'invalid_private';
  return null;
}

/** Si un instructor la puede ver. Una sin materia no es de ningún instructor, así que nadie más la ve */
export const instructorSees = (date: Pick<StudentDate, 'isPrivate' | 'subjectId'>): boolean =>
  !date.isPrivate && date.subjectId !== null;

/** Si para guardar hay que aceptar antes el aviso de privacidad vigente. También al corregir una que ya era visible */
export const needsCurrentNotice = (
  draft: Pick<StudentDateDraft, 'isPrivate' | 'subjectId'>,
  noticeAccepted: boolean,
): boolean => draft.isPrivate === false && draft.subjectId !== null && !noticeAccepted;

/**
 * Si para guardar hay que aceptar antes que el instructor vea el nombre completo. La misma regla que save_student_date.
 * Corregir una que ya estaba visible para esa materia no la vuelve a pedir
 */
export const needsNameConsent = (
  draft: Pick<StudentDateDraft, 'isPrivate' | 'subjectId'>,
  before: Pick<StudentDate, 'isPrivate' | 'subjectId'> | null,
  accepted: boolean,
): boolean =>
  draft.isPrivate === false &&
  draft.subjectId !== null &&
  !accepted &&
  !(before !== null && !before.isPrivate && before.subjectId === draft.subjectId);

// ------------------------------------------------------------------------------------ Lo último conocido, sin conexión
const CacheSchema = z.object({
  viewerId: z.string(),
  dates: z.array(
    z.object({
      id: z.string(),
      kind: StudentDateKindSchema,
      subjectId: z.string().nullable(),
      subjectTitle: z.string().nullable(),
      day: DaySchema,
      note: z.string(),
      isPrivate: z.boolean(),
    }),
  ),
});

/** Lo último que se leyó de esta cuenta en este equipo. Vacío si no hay nada, si es de otra cuenta o si no se entiende */
export function readCachedDates(viewerId: string): StudentDate[] {
  try {
    const raw = localStorage.getItem(STUDENT_DATES_KEY);
    if (raw === null) return [];
    const parsed = CacheSchema.safeParse(JSON.parse(raw));
    return parsed.success && parsed.data.viewerId === viewerId ? parsed.data.dates : [];
  } catch {
    return [];
  }
}

/** Guarda lo último leído. Solo queda la cuenta más reciente, para no juntar fechas de varias personas en un equipo */
export function writeCachedDates(viewerId: string, dates: readonly StudentDate[]): void {
  try {
    localStorage.setItem(STUDENT_DATES_KEY, JSON.stringify({ viewerId, dates }));
  } catch {
    // Sin almacenamiento no se recuerda, y con conexión todo funciona igual
  }
}
