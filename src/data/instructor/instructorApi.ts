// Capa de datos del panel de instructor (D1). Cada llamada es una función de la base que pide sesión, rol instructor
// o admin y dispositivo activo por dentro (migración 20261224000001_instructor_panel.sql). Aquí solo se llaman, se
// validan con zod y se traducen sus errores. Nada lanza. No se lee ninguna tabla con select, solo funciones, así que
// no hay columnas que listar y nunca se pide select * a subjects, blocks ni lessons. El navegador no recibe el id
// de un video ni la ruta de un archivo, y las respuestas correctas solo las ve el dueño de la materia
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { functionErrorCode } from '@/data/payments/functionError';
import {
  lessonVideoStatus as askVideoStatus,
  type VideoStatusInput,
} from '@/data/video/videoStatus';
import type { StudentDateKind } from '@/data/schemas/studentDates';
import {
  forgetUpload,
  isSameFile,
  KEEP_UPLOAD,
  keepUpload,
  readKeptUpload,
  type KeptUpload,
} from '@/data/video/uploadMemory';
import { lessonVideoLimits as askVideoLimits } from '@/data/video/videoLimits';
import {
  requestVideoUpload,
  uploadVideoDirect,
  type UploadRequestFailure,
} from '@/data/video/videoUpload';
import {
  EarningsRowSchema,
  RoyaltyNowSchema,
  LessonDetailSchema,
  MonthRowSchema,
  MyPayoutsSchema,
  ProfileSchema,
  QuizDetailSchema,
  QuizResultDetailSchema,
  QuizResultsSchema,
  QuizRowSchema,
  SaleRowSchema,
  StudentDateRowSchema,
  StudentRowSchema,
  SubjectRowSchema,
  SubjectTreeSchema,
  UploadReplySchema,
  type ContentStatus,
  type QuizStatus,
  type QuestionKind,
} from './schemas';

export type InstructorCloud = Pick<SupabaseClient, 'rpc' | 'functions'>;

export type InstructorFailure =
  'not_instructor' | 'not_found' | 'no_session' | 'network' | 'invalid' | 'unknown';
export type InstructorResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: InstructorFailure; hint?: string; message?: string };

/** Filas por página de las listas largas. Las funciones de la base topan en 200 */
export const INSTRUCTOR_PAGE_SIZE = 50;

interface RpcError {
  code?: string | undefined;
  message?: string | undefined;
  hint?: string | undefined;
}

function failureOf(error: RpcError): InstructorResult<never> {
  const extra = {
    ...(error.hint ? { hint: error.hint } : {}),
    ...(error.message ? { message: error.message } : {}),
  };
  if (error.code === '42501') {
    // Lo ajeno y lo que no existe contestan igual, con el hint not_found
    return {
      ok: false,
      reason: error.hint === 'not_found' ? 'not_found' : 'not_instructor',
      ...extra,
    };
  }
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  if (error.code === '22023') return { ok: false, reason: 'invalid', ...extra };
  // Sin código es que la petición ni llegó al servidor
  if (!error.code) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'unknown' };
}

/** PostgREST no encuentra la función, o la base dice que no existe. La migración que la trae se aplica después */
const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

/** El hint de una función que el servidor todavía no tiene. Cada pantalla lo dice con sus palabras */
export const SERVER_UPDATE_NEEDED = 'server_update_needed';

/**
 * Con newer, la función llegó en una migración posterior a la página. Si el servidor todavía no la tiene, la falla
 * lleva el hint server_update_needed para que la pantalla lo diga claro en lugar de un error genérico
 */
async function call<T>(
  cloud: InstructorCloud,
  fn: string,
  args: Record<string, unknown> | undefined,
  read: (data: unknown) => T | null,
  newer = false,
): Promise<InstructorResult<T>> {
  try {
    const reply = await cloud.rpc(fn, args);
    if (reply.error && newer && MISSING_FUNCTION_CODES.has(reply.error.code))
      return { ok: false, reason: 'unknown', hint: SERVER_UPDATE_NEEDED };
    if (reply.error) return failureOf(reply.error);
    const value = read(reply.data);
    return value === null ? { ok: false, reason: 'unknown' } : { ok: true, value };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

const parseWith =
  <S extends z.ZodType>(schema: S) =>
  (data: unknown): z.infer<S> | null => {
    const parsed = schema.safeParse(data);
    return parsed.success ? parsed.data : null;
  };
const listOf = <S extends z.ZodType>(schema: S) => parseWith(z.array(schema));
const asId = (data: unknown): string | null =>
  typeof data === 'string' && data !== '' ? data : null;
const done = (): true => true;

// ---------------------------------------------------------------------------------------------------
// Modelos para las pantallas
// ---------------------------------------------------------------------------------------------------

export interface SubjectSummary {
  id: string;
  slug: string;
  title: string;
  description: string;
  status: ContentStatus;
  blockCount: number;
  lessonCount: number;
}

export interface TreeLesson {
  id: string;
  title: string;
  status: ContentStatus;
  durationSeconds: number | null;
  assetCount: number;
  quizCount: number;
  /** Ya tiene un video listo. undefined si el servidor todavía no lo dice, y entonces no se afirma que falte */
  hasVideo?: boolean | undefined;
  /** No tiene video, pero el que se subió se está procesando o espera que se confirme */
  videoPending?: boolean | undefined;
  /** Cuántos PDF e imágenes lleva, sin contar videos */
  fileCount?: number | undefined;
}

export interface TreeBlock {
  id: string;
  title: string;
  description: string;
  status: ContentStatus;
  lessons: TreeLesson[];
}

export interface SubjectTree {
  id: string;
  title: string;
  description: string;
  status: ContentStatus;
  blocks: TreeBlock[];
}

export interface LessonAsset {
  id: string;
  kind: 'video' | 'pdf' | 'image';
  part: number;
  title: string;
  durationSeconds: number | null;
  source: 'bunny' | 'youtube' | 'storage';
}

export interface LessonDetail {
  id: string;
  blockId: string;
  subjectId: string;
  title: string;
  description: string;
  durationSeconds: number | null;
  status: ContentStatus;
  isFreeSample: boolean;
  assets: LessonAsset[];
}

export interface QuizSummary {
  id: string;
  title: string;
  status: QuizStatus;
  timeLimitSeconds: number | null;
  questionCount: number;
}

export interface QuizQuestion {
  id: string;
  kind: QuestionKind;
  prompt: string;
  options: { id: string; text: string }[];
  /** Ids de opción, ["true"] o ["false"], o las respuestas aceptadas de completar. null es una pregunta abierta */
  correct: string[] | null;
  explanation: string;
  biasTags: { tag: string; aiGenerated: boolean }[];
}

export interface QuizDetail {
  id: string;
  title: string;
  status: QuizStatus;
  timeLimitSeconds: number | null;
  questionCount: number;
  scope: 'lesson' | 'block' | 'subject';
  hasAttempts: boolean;
  questions: QuizQuestion[];
}

export type QuestionInput = Omit<QuizQuestion, 'id'> & { id?: string | undefined };

export interface StudentRow {
  alias: string;
  subjectId: string;
  subjectTitle: string;
  accessUntil: string;
  lessonsDone: number;
  lessonsTotal: number;
}

export interface SaleRow {
  paidAt: string;
  kind: string;
  title: string | null;
  subjectTitle: string;
  amountMxn: number;
}

export interface MonthTotal {
  month: string;
  orders: number;
  totalMxn: number;
}

export type ContentKind = 'subject' | 'block' | 'lesson';
export type QuizScope = 'lesson' | 'block' | 'subject';

// ---------------------------------------------------------------------------------------------------
// Materias, bloques y clases
// ---------------------------------------------------------------------------------------------------

export function listSubjects(cloud: InstructorCloud) {
  return call<SubjectSummary[]>(cloud, 'instr_list_subjects', undefined, (data) => {
    const rows = listOf(SubjectRowSchema)(data ?? []);
    return rows === null
      ? null
      : rows.map((r) => ({
          id: r.id,
          slug: r.slug,
          title: r.title,
          description: r.description,
          status: r.status,
          blockCount: r.block_count,
          lessonCount: r.lesson_count,
        }));
  });
}

export function getSubject(cloud: InstructorCloud, subjectId: string) {
  return call<SubjectTree>(cloud, 'instr_get_subject', { p_subject: subjectId }, (data) => {
    const t = parseWith(SubjectTreeSchema)(data);
    return t === null
      ? null
      : {
          id: t.id,
          title: t.title,
          description: t.description,
          status: t.status,
          blocks: t.blocks.map((b) => ({
            id: b.id,
            title: b.title,
            description: b.description,
            status: b.status,
            lessons: b.lessons.map((l) => ({
              id: l.id,
              title: l.title,
              status: l.status,
              durationSeconds: l.duration_seconds,
              assetCount: l.asset_count,
              quizCount: l.quiz_count,
              hasVideo: l.has_video,
              videoPending: l.video_pending,
              fileCount: l.file_count,
            })),
          })),
        };
  });
}

export const createSubject = (cloud: InstructorCloud, title: string, description: string) =>
  call(cloud, 'instr_create_subject', { p_title: title, p_description: description }, asId);

export const updateSubject = (
  cloud: InstructorCloud,
  subjectId: string,
  title: string,
  description: string,
) =>
  call(
    cloud,
    'instr_update_subject',
    { p_subject: subjectId, p_title: title, p_description: description },
    done,
  );

export const createBlock = (
  cloud: InstructorCloud,
  subjectId: string,
  title: string,
  description: string,
) =>
  call(
    cloud,
    'instr_create_block',
    { p_subject: subjectId, p_title: title, p_description: description },
    asId,
  );

export const updateBlock = (
  cloud: InstructorCloud,
  blockId: string,
  title: string,
  description: string,
) =>
  call(
    cloud,
    'instr_update_block',
    { p_block: blockId, p_title: title, p_description: description },
    done,
  );

export const createLesson = (
  cloud: InstructorCloud,
  blockId: string,
  title: string,
  description: string,
  durationSeconds: number | null,
) =>
  call(
    cloud,
    'instr_create_lesson',
    {
      p_block: blockId,
      p_title: title,
      p_description: description,
      p_duration_seconds: durationSeconds,
    },
    asId,
  );

export const updateLesson = (
  cloud: InstructorCloud,
  lessonId: string,
  title: string,
  description: string,
  durationSeconds: number | null,
) =>
  call(
    cloud,
    'instr_update_lesson',
    {
      p_lesson: lessonId,
      p_title: title,
      p_description: description,
      p_duration_seconds: durationSeconds,
    },
    done,
  );

export function getLesson(cloud: InstructorCloud, lessonId: string) {
  return call<LessonDetail>(cloud, 'instr_get_lesson', { p_lesson: lessonId }, (data) => {
    const l = parseWith(LessonDetailSchema)(data);
    return l === null
      ? null
      : {
          id: l.id,
          blockId: l.block_id,
          subjectId: l.subject_id,
          title: l.title,
          description: l.description,
          durationSeconds: l.duration_seconds,
          status: l.status,
          isFreeSample: l.is_free_sample,
          assets: l.assets.map((a) => ({
            id: a.id,
            kind: a.kind,
            part: a.part,
            title: a.title,
            durationSeconds: a.duration_seconds,
            source: a.source,
          })),
        };
  });
}

/**
 * Publica o esconde. Lo que ya se publicó no vuelve a borrador. Devuelve el estado que quedó, y lo que nunca se ha aprobado
 * queda en pending aunque se haya pedido published
 */
export const setStatus = (
  cloud: InstructorCloud,
  kind: ContentKind,
  id: string,
  status: 'published' | 'hidden',
) =>
  call(cloud, 'instr_set_status', { p_kind: kind, p_id: id, p_status: status }, (data) =>
    data === 'published' || data === 'hidden' || data === 'pending' ? data : null,
  );

/**
 * Retira de aprobación lo que el instructor envió y el administrador todavía no aprueba. Vuelve a borrador. Lo permite
 * la migración 20270122000001_instructor_fixes. Un servidor sin ella no conoce el estado draft y contesta invalid con
 * el hint invalid, y eso sale como server_update_needed para que la pantalla lo diga claro
 */
export async function withdrawFromApproval(
  cloud: InstructorCloud,
  kind: ContentKind,
  id: string,
): Promise<InstructorResult<'draft'>> {
  const result = await call(
    cloud,
    'instr_set_status',
    { p_kind: kind, p_id: id, p_status: 'draft' },
    (data) => (data === 'draft' ? data : null),
  );
  if (!result.ok && result.reason === 'invalid' && result.hint === 'invalid')
    return { ok: false, reason: 'unknown', hint: SERVER_UPDATE_NEEDED };
  return result;
}

/**
 * Borra lo que nunca se publicó. Una clase que ya se publicó o que tiene historia de alumnos se archiva. Deja de verse
 * y de venderse, y sus compras, accesos, intentos y avance se quedan en la base
 */
export const deleteItem = (cloud: InstructorCloud, kind: ContentKind, id: string) =>
  call(cloud, 'instr_delete', { p_kind: kind, p_id: id }, done);

/**
 * Pasa una clase a otra unidad del mismo curso y la deja al final. El instructor mueve lo que nunca se ha publicado. Una
 * clase publicada o escondida solo la mueve el administrador, y la base contesta con el hint published_move
 */
export const moveLesson = (cloud: InstructorCloud, lessonId: string, blockId: string) =>
  call(cloud, 'instr_move_lesson', { p_lesson: lessonId, p_block: blockId }, done, true);

/** Qué pasaría al eliminar una clase, para decirlo antes de confirmar */
export interface LessonDeleteCheck {
  /** delete la borra. archive la quita de todas partes y conserva su historia */
  mode: 'delete' | 'archive';
  /** Alumnos con un acceso vigente dado a esa clase en particular */
  students: number;
  /** Por qué quien pregunta no puede eliminarla, o null si puede */
  blocked: 'has_students' | 'has_open_order' | null;
}

const LessonDeleteCheckSchema = z.object({
  mode: z.enum(['delete', 'archive']),
  students: z.number().int().nonnegative(),
  blocked: z.enum(['has_students', 'has_open_order']).nullable(),
});

export async function lessonDeleteCheck(
  cloud: InstructorCloud,
  lessonId: string,
): Promise<InstructorResult<LessonDeleteCheck>> {
  try {
    const reply = await cloud.rpc('instr_lesson_delete_check', { p_lesson: lessonId });
    if (reply.error) {
      if (MISSING_FUNCTION_CODES.has(reply.error.code))
        return { ok: false, reason: 'unknown', hint: SERVER_UPDATE_NEEDED };
      return failureOf(reply.error);
    }
    const parsed = LessonDeleteCheckSchema.safeParse(reply.data);
    return parsed.success ? { ok: true, value: parsed.data } : { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Nuevo orden de los bloques de una materia (parent es la materia) o de las clases de un bloque */
export const reorder = (
  cloud: InstructorCloud,
  kind: 'block' | 'lesson',
  parentId: string,
  ids: string[],
) => call(cloud, 'instr_reorder', { p_kind: kind, p_parent: parentId, p_ids: ids }, done);

// ---------------------------------------------------------------------------------------------------
// Cuestionarios (contrato en docs/CUESTIONARIOS.md)
// ---------------------------------------------------------------------------------------------------

export function listQuizzes(cloud: InstructorCloud, scope: QuizScope, scopeId: string) {
  return call<QuizSummary[]>(
    cloud,
    'instr_list_quizzes',
    { p_scope: scope, p_id: scopeId },
    (data) => {
      const rows = listOf(QuizRowSchema)(data ?? []);
      return rows === null
        ? null
        : rows.map((q) => ({
            id: q.id,
            title: q.title,
            status: q.status,
            timeLimitSeconds: q.time_limit_seconds,
            questionCount: q.question_count,
          }));
    },
  );
}

export function getQuiz(cloud: InstructorCloud, quizId: string) {
  return call<QuizDetail>(cloud, 'instr_get_quiz', { p_quiz: quizId }, (data) => {
    const q = parseWith(QuizDetailSchema)(data);
    return q === null
      ? null
      : {
          id: q.id,
          title: q.title,
          status: q.status,
          timeLimitSeconds: q.time_limit_seconds,
          questionCount: q.question_count,
          scope: q.scope,
          hasAttempts: q.has_attempts,
          questions: q.questions.map((k) => ({
            id: k.id,
            kind: k.kind,
            prompt: k.prompt,
            options: k.options,
            correct: k.correct,
            explanation: k.explanation,
            biasTags: k.bias_tags.map((b) => ({ tag: b.tag, aiGenerated: b.ai_generated })),
          })),
        };
  });
}

export const createQuiz = (
  cloud: InstructorCloud,
  scope: QuizScope,
  scopeId: string,
  title: string,
  timeLimitSeconds: number | null,
) =>
  call(
    cloud,
    'instr_create_quiz',
    { p_scope: scope, p_scope_id: scopeId, p_title: title, p_time_limit_seconds: timeLimitSeconds },
    asId,
  );

export const updateQuiz = (
  cloud: InstructorCloud,
  quizId: string,
  title: string,
  timeLimitSeconds: number | null,
) =>
  call(
    cloud,
    'instr_update_quiz',
    { p_quiz: quizId, p_title: title, p_time_limit_seconds: timeLimitSeconds },
    done,
  );

export const setQuizStatus = (
  cloud: InstructorCloud,
  quizId: string,
  status: 'published' | 'hidden',
) =>
  call(cloud, 'instr_set_quiz_status', { p_quiz: quizId, p_status: status }, (data) =>
    data === 'published' || data === 'hidden' ? data : null,
  );

export const deleteQuiz = (cloud: InstructorCloud, quizId: string) =>
  call(cloud, 'instr_delete_quiz', { p_quiz: quizId }, done);

/** Crea la pregunta (sin id) o la reemplaza. La forma de cada tipo la revisa la base */
export const saveQuestion = (cloud: InstructorCloud, quizId: string, question: QuestionInput) =>
  call(
    cloud,
    'instr_save_question',
    {
      p_quiz: quizId,
      p_id: question.id ?? null,
      p_kind: question.kind,
      p_prompt: question.prompt,
      p_options: question.options,
      p_correct: question.correct,
      p_explanation: question.explanation,
      p_bias_tags: question.biasTags.map((b) => ({ tag: b.tag, ai_generated: b.aiGenerated })),
    },
    asId,
  );

export const deleteQuestion = (cloud: InstructorCloud, questionId: string) =>
  call(cloud, 'instr_delete_question', { p_question: questionId }, done);

export const reorderQuestions = (cloud: InstructorCloud, quizId: string, ids: string[]) =>
  call(cloud, 'instr_reorder_questions', { p_quiz: quizId, p_ids: ids }, done);

// ---------------------------------------------------------------------------------------------------
// Alumnos, ventas y página de citas
// ---------------------------------------------------------------------------------------------------

function readStudents(data: unknown): StudentRow[] | null {
  const rows = listOf(StudentRowSchema)(data ?? []);
  return rows === null
    ? null
    : rows.map((r) => ({
        alias: r.alias,
        subjectId: r.subject_id,
        subjectTitle: r.subject_title,
        accessUntil: r.access_until,
        lessonsDone: r.lessons_done,
        lessonsTotal: r.lessons_total,
      }));
}

export function listStudents(
  cloud: InstructorCloud,
  options: { subjectId?: string | null; page?: number } = {},
) {
  const page = options.page ?? 0;
  return call<StudentRow[]>(
    cloud,
    'instr_students',
    {
      p_subject: options.subjectId ?? null,
      p_limit: INSTRUCTOR_PAGE_SIZE,
      p_offset: page * INSTRUCTOR_PAGE_SIZE,
    },
    readStudents,
  );
}

export function listSales(
  cloud: InstructorCloud,
  options: { from?: string | null; to?: string | null; page?: number } = {},
) {
  const page = options.page ?? 0;
  return call<SaleRow[]>(
    cloud,
    'instr_sales',
    {
      p_from: options.from ?? null,
      p_to: options.to ?? null,
      p_limit: INSTRUCTOR_PAGE_SIZE,
      p_offset: page * INSTRUCTOR_PAGE_SIZE,
    },
    (data) => {
      const rows = listOf(SaleRowSchema)(data ?? []);
      return rows === null
        ? null
        : rows.map((r) => ({
            paidAt: r.paid_at,
            kind: r.kind,
            title: r.title,
            subjectTitle: r.subject_title,
            amountMxn: r.amount_mxn,
          }));
    },
  );
}

export function salesByMonth(cloud: InstructorCloud, months = 12) {
  return call<MonthTotal[]>(cloud, 'instr_sales_by_month', { p_months: months }, (data) => {
    const rows = listOf(MonthRowSchema)(data ?? []);
    return rows === null
      ? null
      : rows.map((r) => ({ month: r.month, orders: r.orders, totalMxn: r.total_mxn }));
  });
}

/** Cuántas filas pide de una vez la lista completa de alumnos. Es el tope de la función de la base */
const STUDENTS_BATCH = 200;
/** Hasta cuántos alumnos se traen para buscar y exportar. Arriba de esto la pantalla avisa que la lista está cortada */
export const STUDENTS_MAX = 2000;

export interface StudentList {
  rows: StudentRow[];
  /** Hay más alumnos de los que se trajeron */
  truncated: boolean;
}

/**
 * Todos los alumnos de un curso, o de todos, para buscar y exportar sin ir página por página. Pide de 200 en 200 hasta
 * que una tanda llega incompleta o se alcanza el tope
 */
export async function listAllStudents(
  cloud: InstructorCloud,
  subjectId: string | null = null,
): Promise<InstructorResult<StudentList>> {
  const rows: StudentRow[] = [];
  for (let offset = 0; offset < STUDENTS_MAX; offset += STUDENTS_BATCH) {
    const batch = await call<StudentRow[]>(
      cloud,
      'instr_students',
      { p_subject: subjectId, p_limit: STUDENTS_BATCH, p_offset: offset },
      readStudents,
    );
    if (!batch.ok) return batch;
    rows.push(...batch.value);
    if (batch.value.length < STUDENTS_BATCH) return { ok: true, value: { rows, truncated: false } };
  }
  return { ok: true, value: { rows, truncated: true } };
}

/** Una fecha que un alumno anotó y no marcó como privada. Nunca correo, teléfono ni id de cuenta */
export interface StudentDateRow {
  /** El nombre completo que dio en su cuenta, o su alias si no lo ha dado */
  name: string;
  subjectId: string;
  subjectTitle: string;
  kind: StudentDateKind;
  /** AAAA-MM-DD */
  day: string;
  /** Texto libre del alumno. Se pinta como texto, nunca como HTML */
  note: string;
}

const DATES_BATCH = 500;
/** Hasta cuántas fechas se traen. Arriba de esto la pantalla avisa que la lista está cortada */
export const STUDENT_DATES_MAX = 2000;

export interface StudentDateList {
  rows: StudentDateRow[];
  truncated: boolean;
}

function readStudentDates(data: unknown): StudentDateRow[] | null {
  const rows = listOf(StudentDateRowSchema)(data ?? []);
  return rows === null
    ? null
    : rows.map((r) => ({
        name: r.student_name,
        subjectId: r.subject_id,
        subjectTitle: r.subject_title,
        kind: r.kind,
        day: r.day,
        note: r.note,
      }));
}

/**
 * Las fechas de los alumnos con acceso vigente a las materias de quien llama, lo próximo primero. Quién puede ver qué lo
 * decide la base (instr_student_dates). Si el servidor todavía no la tiene, la falla lleva server_update_needed
 */
export async function listStudentDates(
  cloud: InstructorCloud,
  subjectId: string | null = null,
): Promise<InstructorResult<StudentDateList>> {
  const rows: StudentDateRow[] = [];
  for (let offset = 0; offset < STUDENT_DATES_MAX; offset += DATES_BATCH) {
    const batch = await call<StudentDateRow[]>(
      cloud,
      'instr_student_dates',
      { p_subject: subjectId, p_limit: DATES_BATCH, p_offset: offset },
      readStudentDates,
      true,
    );
    if (!batch.ok) return batch;
    rows.push(...batch.value);
    if (batch.value.length < DATES_BATCH) return { ok: true, value: { rows, truncated: false } };
  }
  return { ok: true, value: { rows, truncated: true } };
}

export interface MonthEarnings {
  month: string;
  orders: number;
  /** Lo cobrado en el mes, con IVA */
  grossMxn: number;
  ivaMxn: number;
  /** Lo cobrado sin IVA */
  netOfIvaMxn: number;
  /** Lo devuelto o perdido en un contracargo, sin IVA */
  refundedMxn: number;
  /** Comisiones de promotores */
  commissionMxn: number;
  /** Sobre esto se calcula la regalía. netOfIvaMxn menos devoluciones y comisiones */
  royaltyBaseMxn: number;
  /** Regalía de la plataforma */
  royaltyMxn: number;
  /** Lo que le toca al instructor */
  balanceMxn: number;
  /** La tasa de IVA de ese mes. null es que no hay ninguna guardada y la cuenta queda pendiente */
  ivaPct: number | null;
  /** El día desde el que vale, AAAA-MM-DD. null es desde siempre */
  ivaSince: string | null;
  /** Los porcentajes totales de regalía que usaron las ventas de ese mes. Vacío si no había regalía definida */
  royaltyPcts: number[];
}

/** Lo cobrado y lo que le toca al instructor, por mes. La cuenta es la misma del tablero del administrador */
export function earningsByMonth(cloud: InstructorCloud, months = 12) {
  return call<MonthEarnings[]>(
    cloud,
    'instr_royalty_by_month',
    { p_months: months },
    (data) => {
      const rows = listOf(EarningsRowSchema)(data ?? []);
      return rows === null
        ? null
        : rows.map((r) => ({
            month: r.month,
            orders: r.orders,
            grossMxn: r.gross_mxn,
            ivaMxn: r.iva_mxn,
            netOfIvaMxn: r.net_of_iva_mxn,
            refundedMxn: r.refunded_mxn,
            commissionMxn: r.commission_mxn,
            royaltyBaseMxn: r.royalty_base_mxn,
            royaltyMxn: r.royalty_mxn,
            balanceMxn: r.balance_mxn,
            ivaPct: r.iva_pct,
            ivaSince: r.iva_since,
            royaltyPcts: r.royalty_pcts,
          }));
    },
    true,
  );
}

/** El porcentaje total de regalía de la plataforma vigente hoy. null si no hay ninguno definido */
export function royaltyNow(cloud: InstructorCloud) {
  return call<{ pct: number | null }>(
    cloud,
    'instr_royalty_now',
    {},
    (data) => {
      const parsed = RoyaltyNowSchema.safeParse(data ?? null);
      return parsed.success ? { pct: parsed.data } : null;
    },
    true,
  );
}

/** Un mes cerrado, con lo que le tocó, los ajustes de meses anteriores que entraron en él y lo que se le pagó por él */
export interface PayoutMonth {
  /** El día 1 del mes, AAAA-MM-DD */
  month: string;
  /** Lo que le toca en ese cierre, con los ajustes ya sumados */
  owedMxn: number;
  adjustmentsMxn: number;
  paidMxn: number;
}

/** Una transferencia que recibió, o la anulación de una con el monto en negativo */
export interface ReceivedPayout {
  /** El mes cerrado que paga */
  month: string;
  amountMxn: number;
  /** El día de la transferencia, AAAA-MM-DD */
  paidOn: string;
  reference: string;
  /** Es la anulación de un pago anterior */
  voids: boolean;
}

export interface MyPayouts {
  /** El último mes cerrado. null es que el admin todavía no cierra ninguno */
  closedThrough: string | null;
  owedMxn: number;
  paidMxn: number;
  pendingMxn: number;
  /** Del cierre más reciente al más antiguo */
  months: PayoutMonth[];
  /** Del más reciente al más antiguo */
  payouts: ReceivedPayout[];
}

/** Lo que le tocó de cada mes cerrado, lo que se le pagó y lo pendiente. Las cuentas son las del libro del admin */
export function myPayouts(cloud: InstructorCloud) {
  return call<MyPayouts>(
    cloud,
    'instr_my_payouts',
    {},
    (data) => {
      const parsed = MyPayoutsSchema.safeParse(data ?? null);
      if (!parsed.success) return null;
      const value = parsed.data;
      return {
        closedThrough: value.closed_through,
        owedMxn: value.owed_mxn,
        paidMxn: value.paid_mxn,
        pendingMxn: value.pending_mxn,
        months: value.months.map((m) => ({
          month: m.month,
          owedMxn: m.owed_mxn,
          adjustmentsMxn: m.adjustments_mxn,
          paidMxn: m.paid_mxn,
        })),
        payouts: value.payouts.map((p) => ({
          month: p.month,
          amountMxn: p.amount_mxn,
          paidOn: p.paid_on,
          reference: p.reference,
          voids: p.voids,
        })),
      };
    },
    true,
  );
}

// ---------------------------------------------------------------------------------------------------
// Resultados de los cuestionarios. Solo agregados, sin identificar a ningún alumno
// ---------------------------------------------------------------------------------------------------

export interface QuizResultRow {
  id: string;
  title: string;
  status: QuizStatus;
  scope: QuizScope;
  questionCount: number;
  subjectId: string;
  subjectTitle: string;
  blockTitle: string | null;
  lessonTitle: string | null;
  /** Intentos de alumnos, sin los del equipo */
  attempts: number;
  /** Alumnos distintos */
  students: number;
  /** Intentos enviados fuera de tiempo. No entran al promedio */
  lateAttempts: number;
  /** Todavía no llega al mínimo de intentos y no hay promedio */
  calibrating: boolean;
  average: number | null;
}

export interface QuizResults {
  /** Intentos dentro de tiempo que pide la base para dar un promedio */
  minAttempts: number;
  quizzes: QuizResultRow[];
}

export interface QuestionResult {
  id: string;
  position: number;
  kind: QuestionKind;
  prompt: string;
  /** Pregunta abierta. No se califica y no lleva porcentaje */
  open: boolean;
  graded: number;
  correct: number;
  unanswered: number;
  /** Porcentaje de acierto. null si es abierta o si todavía tiene pocas respuestas */
  correctPct: number | null;
}

export interface QuizResultDetail {
  minAttempts: number;
  attempts: number;
  calibrating: boolean;
  questions: QuestionResult[];
}

/** Un renglón por cuestionario publicado o escondido de los cursos de quien llama, o de un solo curso */
export function listQuizResults(cloud: InstructorCloud, subjectId: string | null = null) {
  return call<QuizResults>(
    cloud,
    'instr_quiz_results',
    { p_subject: subjectId },
    (data) => {
      const parsed = parseWith(QuizResultsSchema)(data);
      return parsed === null
        ? null
        : {
            minAttempts: parsed.min_attempts,
            quizzes: parsed.quizzes.map((q) => ({
              id: q.id,
              title: q.title,
              status: q.status,
              scope: q.scope,
              questionCount: q.question_count,
              subjectId: q.subject_id,
              subjectTitle: q.subject_title,
              blockTitle: q.block_title,
              lessonTitle: q.lesson_title,
              attempts: q.attempts,
              students: q.students,
              lateAttempts: q.late_attempts,
              calibrating: q.calibrating,
              average: q.average,
            })),
          };
    },
    true,
  );
}

/** El acierto de cada pregunta de un cuestionario. Mientras calibra no trae preguntas */
export function getQuizResult(cloud: InstructorCloud, quizId: string) {
  return call<QuizResultDetail>(
    cloud,
    'instr_quiz_result',
    { p_quiz: quizId },
    (data) => {
      const parsed = parseWith(QuizResultDetailSchema)(data);
      return parsed === null
        ? null
        : {
            minAttempts: parsed.min_attempts,
            attempts: parsed.attempts,
            calibrating: parsed.calibrating,
            questions: parsed.questions.map((q) => ({
              id: q.id,
              position: q.position,
              kind: q.kind,
              prompt: q.prompt,
              open: q.open,
              graded: q.graded_count,
              correct: q.correct_count,
              unanswered: q.unanswered_count,
              correctPct: q.correct_pct,
            })),
          };
    },
    true,
  );
}

/** La dirección guardada de su página de citas, o un texto vacío si no hay */
export const getBookingUrl = (cloud: InstructorCloud) =>
  call<string>(cloud, 'instr_my_profile', undefined, (data) => {
    const p = parseWith(ProfileSchema)(data);
    return p === null ? null : (p.booking_url ?? '');
  });

/** Guarda la dirección de su página de citas. Vacía la quita. Devuelve lo que quedó guardado, vacío si se quitó */
export const setBookingUrl = (cloud: InstructorCloud, url: string) =>
  call<string>(cloud, 'instr_set_booking_url', { p_url: url }, (data) =>
    data === null ? '' : typeof data === 'string' ? data : null,
  );

// ---------------------------------------------------------------------------------------------------
// Archivos y video
// ---------------------------------------------------------------------------------------------------

export type FileFailure =
  | 'forbidden'
  | 'too_large'
  | 'type'
  | 'rejected'
  | 'unauthorized'
  | 'unavailable'
  | 'rate_limited'
  | 'failed';
export type FileResult = { ok: true } | { ok: false; reason: FileFailure };

export { FILE_LIMITS, fileLimitBytes } from './fileLimits';

async function fileErrorOf(error: unknown): Promise<FileFailure> {
  const code = await functionErrorCode(error);
  switch (code) {
    case 'forbidden':
    case 'too_large':
    case 'type':
    case 'rejected':
    case 'unauthorized':
    case 'unavailable':
    case 'rate_limited':
      return code;
    default:
      return 'failed';
  }
}

/** Sube un PDF o una imagen. El servidor decide el tipo por el contenido y arma la ruta */
export async function uploadLessonFile(
  cloud: InstructorCloud,
  lessonId: string,
  file: File,
  title: string,
): Promise<FileResult> {
  try {
    const body = new FormData();
    body.set('lessonId', lessonId);
    body.set('title', title);
    body.set('file', file);
    const reply = await cloud.functions.invoke<unknown>('lesson-file-upload', { body });
    if (reply.error) return { ok: false, reason: await fileErrorOf(reply.error) };
    return UploadReplySchema.safeParse(reply.data).success
      ? { ok: true }
      : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export async function removeLessonFile(
  cloud: InstructorCloud,
  assetId: string,
): Promise<FileResult> {
  try {
    const reply = await cloud.functions.invoke<unknown>('lesson-file-upload', {
      body: { action: 'delete', assetId },
    });
    if (reply.error) return { ok: false, reason: await fileErrorOf(reply.error) };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Pide al servidor vaciar del cubo los archivos de lo que se borró. No importa si falla, queda pendiente */
export async function sweepLessonFiles(cloud: InstructorCloud): Promise<FileResult> {
  try {
    const reply = await cloud.functions.invoke<unknown>('lesson-file-upload', {
      body: { action: 'sweep' },
    });
    if (reply.error) return { ok: false, reason: await fileErrorOf(reply.error) };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** cannot_resume es que la subida que se había cortado ya no se puede seguir. Volver a subirla empieza de cero */
export type VideoFailure = UploadRequestFailure | 'aborted';
/**
 * incomplete es que el servidor ya había anotado la subida cuando falló o se canceló. La clase sigue con el video que
 * tenía, pero queda un archivo a medias en Bunny. Con false no quedó nada
 */
export type VideoResult =
  | { ok: true }
  /** unreachable es que al pedir la subida no hubo respuesta, como cuando se cae la red. No quedó nada */
  | { ok: false; reason: VideoFailure; incomplete: false; unreachable?: true }
  /** videoId es el que se firmó para esta subida. Sirve para cancelar esa y no la de otra persona */
  | { ok: false; reason: VideoFailure; incomplete: true; videoId: string };

/**
 * Sube el video con la subida de C1, tal cual. lesson-video-upload crea el video en Bunny y anota la subida,
 * y el archivo va directo del navegador a Bunny, sin pasar por nuestro servidor. La clase no cambia aquí. Cambia cuando
 * el servidor ve que Bunny terminó de procesarlo. Si este navegador recuerda una subida cortada de ese mismo archivo, la sigue
 * donde iba
 */
export async function uploadLessonVideo(
  cloud: InstructorCloud,
  input: {
    lessonId: string;
    part: number;
    title: string;
    file: File;
    onProgress?: (sent: number, total: number) => void;
    /** Se cortó la conexión y se vuelve a intentar en waitMs. El siguiente onProgress es que ya siguió */
    onRetry?: (waitMs: number) => void;
    /** Cancela la subida. Responde aborted */
    signal?: AbortSignal;
  },
): Promise<VideoResult> {
  const { lessonId, part, file } = input;
  const kept = readKeptUpload(lessonId, part);
  // Con otro archivo no se sigue la que se cortó. El servidor la da por cancelada al anotar la nueva y la limpia
  const resumed = kept !== null && isSameFile(kept, file) ? kept : null;
  // requestVideoUpload solo usa cloud.functions, que InstructorCloud ya trae
  const target = await requestVideoUpload(cloud as SupabaseClient, {
    lessonId,
    part,
    title: input.title,
    file,
    ...(resumed ? { resume: resumed.job } : {}),
  });
  // Cuando el servidor contesta con un error no guardó nada, y la clase sigue como estaba. El caso que no se puede
  // saber desde aquí es que la respuesta se pierda en el camino después de guardar. Se trata como que no cambió
  if (!target.ok) {
    if (target.reason === 'cannot_resume') forgetUpload(lessonId, part);
    return {
      ok: false,
      reason: target.reason,
      incomplete: false,
      ...(target.unreachable ? { unreachable: true } : {}),
    };
  }
  const { job, videoId, expiresAt } = target.target;
  let memory: KeptUpload | null = resumed;
  if (!resumed) forgetUpload(lessonId, part);
  const sent = await uploadVideoDirect(target.target, file, {
    ...(resumed ? { uploadUrl: resumed.uploadUrl } : {}),
    onCreated: (uploadUrl) => {
      if (job === undefined) return;
      const { name, size, lastModified } = file;
      memory = { job, uploadUrl, name, size, lastModified, sent: 0, expiresAt };
      keepUpload(lessonId, part, memory);
    },
    onProgress: (done, total) => {
      if (memory) keepUpload(lessonId, part, { ...memory, sent: done });
      input.onProgress?.(done, total);
    },
    ...(input.onRetry ? { onRetry: input.onRetry } : {}),
    ...(input.signal ? { signal: input.signal } : {}),
  });
  if (sent.ok) {
    forgetUpload(lessonId, part);
    return { ok: true };
  }
  // Salir de la pantalla o quedarse sin internet la deja lista para seguirla. Cancelarla no
  const keep =
    sent.reason === 'network' ||
    (sent.reason === 'aborted' && input.signal?.reason === KEEP_UPLOAD);
  if (!keep) forgetUpload(lessonId, part);
  // La firma llegó, así que la subida ya está anotada y el archivo no terminó de llegar
  return {
    ok: false,
    reason:
      sent.reason === 'aborted' ? 'aborted' : sent.reason === 'gone' ? 'cannot_resume' : 'failed',
    incomplete: true,
    videoId,
  };
}

/** El tope y los tipos de video permitidos. null si no se pudieron leer */
export const lessonVideoLimits = (cloud: InstructorCloud) =>
  askVideoLimits(cloud as SupabaseClient);

/** En qué va el video nuevo de cada parte de la clase, y confirmarlo, dejarlo o regresar al anterior */
export const lessonVideoStatus = (cloud: InstructorCloud, input: VideoStatusInput) =>
  askVideoStatus(cloud as SupabaseClient, input);
