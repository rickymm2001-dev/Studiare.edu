// Reseñas de exalumnos (migración 20270113000001_alumni_reviews.sql, docs/RESENAS_EXALUMNOS.md). La encuesta pública
// /resena las recoge sin cuenta, el admin las aprueba y salen en cada curso que la persona marcó. Habla con la base solo
// por sus funciones, nunca con las tablas. El correo es opcional, solo lo ve el admin y no sale en ninguna lectura
// pública. El porcentaje del descuento de Investigación llega del servidor. Nada lanza, salvo
// las opciones de la encuesta, que así distinguen un fallo de una encuesta cerrada
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { isMissingFunction } from '@/data/catalog/rpcError';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import type { WaitlistInterest, WaitlistStage } from '@/data/waitlist/waitlist';

/** Los tutores que pueden salir en una reseña. La base tiene la misma lista (alumni_reviews_teachers_check) */
export const ALUMNI_TEACHERS = ['joss_millet', 'paco_aviles', 'noe_ceballos'] as const;
export type AlumniTeacher = (typeof ALUMNI_TEACHERS)[number];

/** Los que se marcan en la encuesta general (/resena), en el orden en que los pidió Ricardo */
export const GENERAL_SURVEY_TEACHERS = [
  'joss_millet',
  'paco_aviles',
] as const satisfies readonly AlumniTeacher[];

/**
 * Los tutores con encuesta propia (/resena/noe, 20270211000001_alumni_reviews_noe.sql). Su encuesta no pregunta quién dio
 * la clase y solo ofrece sus materias, las que la base marca con su clave
 */
export const TEACHER_SURVEYS = ['noe_ceballos'] as const satisfies readonly AlumniTeacher[];
export type SurveyTeacher = (typeof TEACHER_SURVEYS)[number];

export const ALUMNI_STATUSES = ['pending', 'published', 'hidden'] as const;
export type AlumniStatus = (typeof ALUMNI_STATUSES)[number];

/** Los topes de la base, para validar igual en el formulario */
export const ALUMNI_NAME_MAX = 80;
export const ALUMNI_BODY_MIN = 10;
export const ALUMNI_BODY_MAX = 500;
export const ALUMNI_SUBJECTS_MAX = 20;
export const ALUMNI_ADMIN_PAGE_SIZE = 25;

export interface AlumniSubject {
  id: string;
  title: string;
  /** El tutor con encuesta propia que da la materia, o null. La base lo manda desde 20270211000001 */
  teacher: AlumniTeacher | null;
}

/** Lo que la encuesta necesita para pintarse */
export interface AlumniOptions {
  subjects: AlumniSubject[];
  /** Si el registro de Investigación está abierto. Cerrado, la pregunta no sale */
  researchOpen: boolean;
  /** El descuento que todavía se ofrece, en porcentaje. 0 es que ya no quedan códigos */
  researchDiscountPct: number;
  /**
   * Si la base ya guarda las preguntas del registro de Investigación (20270212000001). Sin eso la página no las despliega,
   * para no preguntar algo que se perdería
   */
  researchQuestions: boolean;
}

/** Lo que contesta quien dice que sí le interesa Investigación. Las mismas preguntas de /proximamente/investigacion */
export interface ResearchAnswers {
  interest: WaitlistInterest;
  /** Solo cuenta con Otro */
  interestOther: string;
  stage: WaitlistStage | null;
}

export interface AlumniReviewInput {
  name: string;
  /** Vacío si no lo quiso dejar */
  email: string;
  teachers: AlumniTeacher[];
  subjectIds: string[];
  rating: number;
  body: string;
  /** Le interesa Investigación. Con true la base lo registra y le manda el código si quedan */
  research: boolean;
  /** Sus respuestas del registro, solo con research y si la base ya las guarda. null es que no se mandan */
  researchAnswers: ResearchAnswers | null;
  consent: boolean;
  privacyVersion: string;
}

/** Las materias que ofrece cada encuesta. La de un tutor, solo las suyas. La general, las que no son de otro tutor */
export function surveySubjects(options: AlumniOptions, teacher?: SurveyTeacher): AlumniOptions {
  return {
    ...options,
    subjects: options.subjects.filter((subject) =>
      teacher
        ? subject.teacher === teacher
        : subject.teacher === null ||
          GENERAL_SURVEY_TEACHERS.some((general) => general === subject.teacher),
    ),
  };
}

export type AlumniFailure = 'rate_limited' | 'unavailable' | 'invalid' | 'network' | 'failed';
/** Cómo quedó el registro de Investigación. La reseña se guarda aunque ese registro falle */
export type ResearchOutcome = 'none' | 'joined' | 'failed';
export type SubmitAlumniResult =
  { ok: true; research: ResearchOutcome } | { ok: false; reason: AlumniFailure };

export interface AlumniReview {
  name: string;
  teachers: AlumniTeacher[];
  rating: number;
  body: string;
  createdAt: string;
}

export interface AdminAlumniReview extends AlumniReview {
  id: string;
  email: string | null;
  subjects: string[];
  research: boolean;
  status: AlumniStatus;
}

export type AlumniAdminFailure = 'not_admin' | 'no_session' | 'network' | 'unknown';
export type AlumniAdminResult<T> =
  { ok: true; value: T } | { ok: false; reason: AlumniAdminFailure };

export interface AlumniReviewsApi {
  /** null si la encuesta no está abierta. Si no se pudo leer, por la conexión o el servidor, lanza */
  options: () => Promise<AlumniOptions | null>;
  submit: (input: AlumniReviewInput) => Promise<SubmitAlumniResult>;
  /** Las publicadas de un curso. null si no se pudieron leer */
  forSubject: (subjectId: string) => Promise<AlumniReview[] | null>;
  adminList: (
    status: AlumniStatus,
    page: number,
  ) => Promise<AlumniAdminResult<{ rows: AdminAlumniReview[]; total: number }>>;
  setStatus: (id: string, status: AlumniStatus) => Promise<AlumniAdminResult<boolean>>;
  remove: (id: string) => Promise<AlumniAdminResult<boolean>>;
}

type Rpc = Pick<SupabaseClient, 'rpc'>;

const OptionsSchema = z.object({
  open: z.boolean(),
  subjects: z.array(
    z.object({ id: z.uuid(), title: z.string().min(1), teacher: z.string().nullish() }),
  ),
  researchOpen: z.boolean(),
  researchDiscountPct: z.int().min(0).max(100),
  // Antes de 20270212000001 no viene
  researchQuestions: z.boolean().optional(),
});

/** Las opciones, o null si la encuesta está cerrada. No poder leerlas no es lo mismo que cerrada, y entonces lanza */
export async function loadAlumniOptions(cloud: Rpc): Promise<AlumniOptions | null> {
  const reply = await cloud.rpc('alumni_survey_options');
  if (reply.error) {
    // Una base que todavía no tiene la función no tiene encuesta que abrir
    if (isMissingFunction(reply.error)) return null;
    throw new Error('alumni_survey_options');
  }
  const parsed = OptionsSchema.safeParse(reply.data);
  if (!parsed.success || !parsed.data.open) return null;
  const { subjects, researchOpen, researchDiscountPct, researchQuestions } = parsed.data;
  return {
    // Un tutor que esta versión de la página no conoce cuenta como sin tutor, en vez de cerrar la encuesta
    subjects: subjects.map(({ id, title, teacher }) => ({
      id,
      title,
      teacher: ALUMNI_TEACHERS.find((known) => known === teacher) ?? null,
    })),
    researchOpen,
    researchDiscountPct,
    researchQuestions: researchQuestions === true,
  };
}

/** Qué dijo la base. 54000 son demasiados intentos, P0002 que la encuesta está cerrada, 22023 un dato inválido */
export function classifyAlumniError(error: unknown): AlumniFailure {
  if (typeof error !== 'object' || error === null) return 'failed';
  const { code, status } = error as { code?: unknown; status?: unknown };
  if (code === '54000' || status === 429) return 'rate_limited';
  // PGRST202 es que la base todavía no tiene la función
  if (code === 'P0002' || code === 'PGRST202') return 'unavailable';
  if (code === '22023') return 'invalid';
  if (code === undefined || code === '' || code === null) return 'network';
  return 'failed';
}

const SubmitSchema = z.object({
  ok: z.literal(true),
  research: z.enum(['none', 'joined', 'failed']),
});

export async function submitAlumniReview(
  cloud: Rpc,
  input: AlumniReviewInput,
): Promise<SubmitAlumniResult> {
  try {
    const reply = await cloud.rpc('submit_alumni_review', {
      p_name: input.name,
      p_email: input.email === '' ? null : input.email,
      p_teachers: input.teachers,
      p_subjects: input.subjectIds,
      p_rating: input.rating,
      p_body: input.body,
      p_research: input.research,
      p_consent: input.consent,
      p_privacy_version: input.privacyVersion,
      // Los tres van solo con respuestas. Sin ellas la llamada es la de nueve, la que también entiende la base anterior
      ...(input.research && input.researchAnswers
        ? {
            p_research_interest: input.researchAnswers.interest,
            p_research_interest_other:
              input.researchAnswers.interest === 'other'
                ? input.researchAnswers.interestOther.trim() || null
                : null,
            p_research_stage: input.researchAnswers.stage,
          }
        : {}),
    });
    if (reply.error) return { ok: false, reason: classifyAlumniError(reply.error) };
    const parsed = SubmitSchema.safeParse(reply.data);
    return parsed.success
      ? { ok: true, research: parsed.data.research }
      : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

const PublicRowSchema = z.object({
  display_name: z.string().min(1),
  teachers: z.array(z.enum(ALUMNI_TEACHERS)),
  rating: z.int().min(1).max(5),
  body: z.string().min(1),
  created_at: DbTimestampSchema,
});

export async function loadAlumniReviews(
  cloud: Rpc,
  subjectId: string,
): Promise<AlumniReview[] | null> {
  try {
    const reply = await cloud.rpc('public_alumni_reviews', { p_subject: subjectId });
    if (reply.error) return null;
    const parsed = z.array(PublicRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return null;
    return parsed.data.map((row) => ({
      name: row.display_name,
      teachers: row.teachers,
      rating: row.rating,
      body: row.body,
      createdAt: row.created_at,
    }));
  } catch {
    return null;
  }
}

function adminFailure(error: { code?: string | undefined }): {
  ok: false;
  reason: AlumniAdminFailure;
} {
  if (error.code === '42501') return { ok: false, reason: 'not_admin' };
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  if (!error.code) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'unknown' };
}

const AdminRowSchema = PublicRowSchema.extend({
  id: z.uuid(),
  email: z.string().nullable(),
  subjects: z.array(z.string()),
  research: z.boolean(),
  status: z.enum(ALUMNI_STATUSES),
  total: z.coerce.number().int().min(0),
});

export async function listAlumniReviews(
  cloud: Rpc,
  status: AlumniStatus,
  page: number,
): Promise<AlumniAdminResult<{ rows: AdminAlumniReview[]; total: number }>> {
  try {
    const reply = await cloud.rpc('admin_list_alumni_reviews', {
      p_status: status,
      p_limit: ALUMNI_ADMIN_PAGE_SIZE,
      p_offset: page * ALUMNI_ADMIN_PAGE_SIZE,
    });
    if (reply.error) return adminFailure(reply.error);
    const parsed = z.array(AdminRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'unknown' };
    return {
      ok: true,
      value: {
        total: parsed.data[0]?.total ?? 0,
        rows: parsed.data.map((row) => ({
          id: row.id,
          name: row.display_name,
          email: row.email,
          teachers: row.teachers,
          subjects: row.subjects,
          rating: row.rating,
          body: row.body,
          research: row.research,
          status: row.status,
          createdAt: row.created_at,
        })),
      },
    };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

async function adminFlag(
  cloud: Rpc,
  fn: string,
  args: Record<string, unknown>,
): Promise<AlumniAdminResult<boolean>> {
  try {
    const reply = await cloud.rpc(fn, args);
    if (reply.error) return adminFailure(reply.error);
    return typeof reply.data === 'boolean'
      ? { ok: true, value: reply.data }
      : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export const setAlumniStatus = (cloud: Rpc, id: string, status: AlumniStatus) =>
  adminFlag(cloud, 'admin_set_alumni_review_status', { p_id: id, p_status: status });

export const removeAlumniReview = (cloud: Rpc, id: string) =>
  adminFlag(cloud, 'admin_remove_alumni_review', { p_id: id });
