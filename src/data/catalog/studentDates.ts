// Las fechas importantes del alumno que tiene la sesión (migración 20270205000001_student_dates.sql). Viven en el servidor
// para verse en todos sus equipos. Aquí se leen, se guardan y se borran con funciones de la base que toman la cuenta de la
// sesión, nunca de lo que mande el navegador. La validación de verdad es la de la base.
//
// Hay dos juegos de funciones. El de antes, con tipo, materia, día y nota, y el del calendario nuevo
// (20270215000001_calendar_dates.sql), que agrega pendientes, título, horas, color y hecho. Se pregunta primero por el
// nuevo, y solo si la base todavía no lo tiene se usa el de antes. Nunca se guarda con el de antes si ya existe el nuevo
//
// Nada lanza. Si el servidor todavía no tiene la migración o tiene la bandera apagada, queda unavailable. No hay cola de sincronización. Sin conexión
// se muestra lo último que se leyó, que se guarda en este equipo por cuenta, y no se puede guardar nada
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import {
  CalendarDateKindSchema,
  ClockSchema,
  DateColorSchema,
  DaySchema,
  isExamKind,
  STUDENT_DATE_LIMITS,
  StudentDateKindSchema,
  type CalendarDateKind,
  type DateColor,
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

/** Lo que solo guarda el calendario nuevo */
interface DateDetails {
  /** Vacío si no le puso. Entonces se nombra por su tipo y su materia */
  title: string;
  /** HH:MM en la hora de pared del alumno. null es todo el día */
  startsAt: string | null;
  /** Siempre después de startsAt y el mismo día. null si no dijo a qué hora termina */
  endsAt: string | null;
  /** null es el color de su materia */
  color: DateColor | null;
  /** Cuándo marcó hecho un pendiente. null si no lo está */
  doneAt: string | null;
}

/** Una fecha como la pinta el Calendario. Con la base de antes, lo nuevo va vacío */
export interface CalendarDate extends Omit<StudentDate, 'kind'>, DateDetails {
  kind: CalendarDateKind;
}

/** Lo que se manda al guardar en el calendario nuevo. Guardar cambia todos los campos, así que siempre van todos */
export interface CalendarDateInput extends Omit<DateDetails, 'doneAt'> {
  /** null crea una nueva */
  id: string | null;
  kind: CalendarDateKind;
  subjectId: string | null;
  day: string;
  note: string;
  /** La casilla «Que mi instructor vea este examen». Fuera de un examen no cuenta */
  share: boolean;
  /** La casilla de la aceptación. Solo cuenta si hace falta (needsNameConsent) */
  acceptName: boolean;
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
  'invalid_title',
  'title_required',
  'invalid_time',
  'invalid_color',
  'not_pending',
  'invalid_done',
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

const CalendarRowSchema = RowSchema.extend({
  kind: CalendarDateKindSchema,
  starts_at_time: ClockSchema.nullable(),
  ends_at_time: ClockSchema.nullable(),
  title: z.string(),
  color: DateColorSchema.nullable(),
  done_at: z.string().nullable(),
});

interface RpcReplyLike {
  error: unknown;
  status?: number;
}

const codeOf = (error: unknown): unknown =>
  typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;

/** La base no tiene la función. PostgREST contesta 404 con PGRST202 si no la encuentra, y Postgres 42883 */
function isMissing(reply: RpcReplyLike): boolean {
  if (!reply.error) return false;
  const code = codeOf(reply.error);
  return code === 'PGRST202' || code === '42883' || (reply.status === 404 && code !== '0A000');
}

/** No está, o está y con la bandera studentDates apagada en el servidor, que contesta 0A000 */
const isUnavailable = (reply: RpcReplyLike): boolean =>
  isMissing(reply) || codeOf(reply.error) === '0A000';

function saveFailureOf(reply: RpcReplyLike): Extract<StudentDateSaveResult, { ok: false }> {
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

/** Si la fecha es de los tipos que ya existían. Inicio y el camino de antes solo conocen esas */
export const isStudentDate = (date: CalendarDate): date is CalendarDate & StudentDate =>
  date.kind !== 'pending';

/** Una fecha del camino de antes, con lo nuevo vacío */
export const withDetails = (date: StudentDate): CalendarDate => ({
  title: '',
  startsAt: null,
  endsAt: null,
  color: null,
  doneAt: null,
  ...date,
});

export type CalendarDatesResult =
  | {
      ok: true;
      dates: CalendarDate[];
      /** La base ya guarda pendientes, título, horas, color y hecho */
      details: boolean;
    }
  | { ok: false; reason: StudentDatesFailure };

/** missing es que la base todavía no tiene la función, y entonces toca el camino de antes */
async function readCalendar(
  cloud: StudentDatesCloud,
  name: 'my_calendar_dates' | 'my_calendar_dates_export',
): Promise<CalendarDatesResult | 'missing'> {
  try {
    const reply = (await cloud.rpc(name)) as RpcReplyLike & { data?: unknown };
    if (isMissing(reply)) return 'missing';
    if (reply.error) {
      return {
        ok: false,
        reason: isUnavailable(reply) ? 'unavailable' : classifySessionError(reply.error),
      };
    }
    const parsed = z.array(CalendarRowSchema).safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      details: true,
      dates: parsed.data.map((row) => ({
        id: row.id,
        kind: row.kind,
        subjectId: row.subject_id,
        subjectTitle: row.subject_title,
        day: row.day,
        startsAt: row.starts_at_time,
        endsAt: row.ends_at_time,
        title: row.title,
        note: row.note,
        color: row.color,
        isPrivate: row.is_private,
        doneAt: row.done_at,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Las fechas para el Calendario, con pendientes, título, horas, color y hecho si la base ya los tiene */
export async function loadCalendarDates(cloud: StudentDatesCloud): Promise<CalendarDatesResult> {
  const calendar = await readCalendar(cloud, 'my_calendar_dates');
  if (calendar !== 'missing') return calendar;
  const before = await loadMyStudentDates(cloud);
  return before.ok ? { ok: true, details: false, dates: before.dates.map(withDetails) } : before;
}

/** Todas las fechas para Descargar mis datos. Contesta también con la bandera apagada, porque siguen siendo del alumno */
export const loadCalendarDatesExport = (
  cloud: StudentDatesCloud,
): Promise<CalendarDatesResult | 'missing'> => readCalendar(cloud, 'my_calendar_dates_export');

/** id es el de la fecha guardada, para poder deshacer una nueva */
export type CalendarDateSaveResult =
  { ok: true; id: string | null } | Extract<StudentDateSaveResult, { ok: false }>;

/** Crea o cambia una fecha del calendario nuevo. Los cuatro primeros van siempre, aunque sean null */
export async function saveCalendarDate(
  cloud: StudentDatesCloud,
  input: CalendarDateInput,
): Promise<CalendarDateSaveResult> {
  const share = input.share && isExamKind(input.kind);
  try {
    const reply = (await cloud.rpc('save_calendar_date', {
      p_id: input.id,
      p_kind: input.kind,
      p_subject: input.subjectId,
      p_day: input.day,
      p_title: input.title,
      p_note: input.note,
      p_starts_at: input.startsAt,
      p_ends_at: input.endsAt,
      p_color: input.color,
      p_share: share,
      p_accept_name: share && input.acceptName,
    })) as RpcReplyLike & { data?: unknown };
    if (reply.error) return saveFailureOf(reply);
    const id = z.uuid().safeParse(reply.data);
    return { ok: true, id: id.success ? id.data : input.id };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Marca o desmarca un pendiente */
export async function setCalendarDateDone(
  cloud: StudentDatesCloud,
  id: string,
  done: boolean,
): Promise<StudentDateSaveResult> {
  try {
    const reply = (await cloud.rpc('set_calendar_date_done', {
      p_id: id,
      p_done: done,
    })) as RpcReplyLike;
    return reply.error ? saveFailureOf(reply) : { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Crea o cambia una fecha con las funciones de antes */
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

const dayFits = (day: string, today: string): boolean =>
  DaySchema.safeParse(day).success &&
  day >= addDays(today, -STUDENT_DATE_LIMITS.daysBack) &&
  day <= addDays(today, STUDENT_DATE_LIMITS.daysAhead);

/** Lo que se puede avisar antes de mandar. null si se ve bien. La base vuelve a revisar todo */
export function studentDateProblem(
  input: StudentDateDraft,
  today: string,
): StudentDateProblem | null {
  if (input.subjectId === null && input.kind !== 'other') return 'subject_required';
  if (!dayFits(input.day, today)) return 'invalid_day';
  if (input.note.trim().length > STUDENT_DATE_LIMITS.noteMax) return 'invalid_note';
  if (input.isPrivate === null) return 'invalid_private';
  return null;
}

/** Lo mismo para el calendario nuevo. Dos horas HH:MM se comparan como texto */
export function calendarDateProblem(
  input: CalendarDateInput,
  today: string,
): StudentDateProblem | null {
  const title = input.title.trim();
  if (input.kind === 'pending' && title === '') return 'title_required';
  if (title.length > STUDENT_DATE_LIMITS.titleMax) return 'invalid_title';
  if (input.subjectId === null && isExamKind(input.kind)) return 'subject_required';
  if (!dayFits(input.day, today)) return 'invalid_day';
  const { startsAt, endsAt } = input;
  if (startsAt !== null && !ClockSchema.safeParse(startsAt).success) return 'invalid_time';
  if (
    endsAt !== null &&
    (startsAt === null || endsAt <= startsAt || !ClockSchema.safeParse(endsAt).success)
  ) {
    return 'invalid_time';
  }
  if (input.note.trim().length > STUDENT_DATE_LIMITS.noteMax) return 'invalid_note';
  return null;
}

/** Si el instructor de la materia puede ver el examen. En el calendario nuevo nada más que un examen se comparte */
export const sharedExam = (
  date: Pick<CalendarDate, 'kind' | 'isPrivate' | 'subjectId'> | null,
): boolean => date !== null && isExamKind(date.kind) && !date.isPrivate && date.subjectId !== null;

/** Lo que falta aceptar para guardar, con la misma regla que save_calendar_date. null si nada */
export function calendarConsentNeeded(
  input: Pick<CalendarDateInput, 'kind' | 'share' | 'subjectId'>,
  before: Pick<CalendarDate, 'kind' | 'isPrivate' | 'subjectId'> | null,
  accepted: { notice: boolean; name: boolean },
): { notice: boolean; name: boolean } {
  const draft = { isPrivate: !(input.share && isExamKind(input.kind)), subjectId: input.subjectId };
  return {
    notice: needsCurrentNotice(draft, accepted.notice),
    name: needsNameConsent(
      draft,
      before === null ? null : { isPrivate: !sharedExam(before), subjectId: before.subjectId },
      accepted.name,
    ),
  };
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
  // Falta en lo que guardó una versión anterior. Entonces no se sabe
  details: z.boolean().nullable().default(null),
  dates: z.array(
    z.object({
      id: z.string(),
      kind: CalendarDateKindSchema,
      subjectId: z.string().nullable(),
      subjectTitle: z.string().nullable(),
      day: DaySchema,
      note: z.string(),
      isPrivate: z.boolean(),
      title: z.string().default(''),
      startsAt: ClockSchema.nullable().default(null),
      endsAt: ClockSchema.nullable().default(null),
      color: DateColorSchema.nullable().default(null),
      doneAt: z.string().nullable().default(null),
    }),
  ),
});

export interface CachedDates {
  dates: CalendarDate[];
  /** Si la base ya tenía el calendario nuevo la última vez. null si no se sabe */
  details: boolean | null;
}
const NOTHING_CACHED: CachedDates = { dates: [], details: null };

/** Lo último que se leyó de esta cuenta en este equipo. Vacío si no hay nada, si es de otra cuenta o si no se entiende */
export function readCachedDates(viewerId: string): CachedDates {
  try {
    const raw = localStorage.getItem(STUDENT_DATES_KEY);
    if (raw === null) return NOTHING_CACHED;
    const parsed = CacheSchema.safeParse(JSON.parse(raw));
    return parsed.success && parsed.data.viewerId === viewerId
      ? { dates: parsed.data.dates, details: parsed.data.details }
      : NOTHING_CACHED;
  } catch {
    return NOTHING_CACHED;
  }
}

/** Guarda lo último leído. Solo queda la cuenta más reciente, para no juntar fechas de varias personas en un equipo */
export function writeCachedDates(
  viewerId: string,
  dates: readonly (StudentDate | CalendarDate)[],
  details: boolean | null = null,
): void {
  try {
    localStorage.setItem(STUDENT_DATES_KEY, JSON.stringify({ viewerId, details, dates }));
  } catch {
    // Sin almacenamiento no se recuerda, y con conexión todo funciona igual
  }
}
