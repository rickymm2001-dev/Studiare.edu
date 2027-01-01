// Lo de los cursos del alumno para Descargar mis datos. Compras, accesos, avance de clases, intentos de
// cuestionario, fechas importantes y clases marcadas como vistas.
// Solo lee, y solo lo que el alumno ya puede leer con su sesión
//   - Compras. my_orders(), sin los ids de la pasarela
//   - Accesos. my_access(), que da los vigentes. Los vencidos y los retirados no los lee el alumno
//   - Avance de clases. Sus filas de lesson_progress, con su regla por fila
//   - Clases marcadas como vistas. my_lesson_progress(), porque lesson_seen_marks no se lee por la API. Solo qué clase
//     marcó, sin la fecha de la marca, que esa función no devuelve
//   - Intentos de cuestionario. Sus filas de quiz_attempts, solo fecha, tiempo, calificación y conteos. Nunca lo que
//     contestó ni si cada pregunta salió bien, igual que el historial (20270121000002_my_quiz_attempts.sql), para que el
//     archivo no revele respuestas de un cuestionario que ya no puede abrir
//   - Fechas importantes y pendientes. my_calendar_dates_export(), todos los suyos con título, horas, color y hecho, también
//     lo que marcó solo para él y aunque la bandera studentDates esté apagada. Si la base todavía no tiene esa función, lo
//     que da my_student_dates() o, apagada, su tabla
// Cada parte sale por separado. Si una falla, las demás van y el archivo dice cuál faltó y por qué. Nada lanza.
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { loadMyLessonProgress } from '../catalog/lessonProgress';
import { loadMyAccess, loadMyOrders, type AccessEntry, type MyOrder } from '../catalog/myCourses';
import { classifySessionError, type SessionFailure } from '../catalog/rpcError';
import {
  loadCalendarDatesExport,
  loadMyStudentDates,
  type CalendarDate,
  type StudentDate,
} from '../catalog/studentDates';
import { StudentDateKindSchema } from '../schemas/studentDates';

/** Por qué falta una parte. network es que la nube no contestó */
export type CourseExportFailure = SessionFailure | 'network';

export type CourseExportPart<T> =
  { status: 'included'; data: T } | { status: 'unavailable'; reason: CourseExportFailure };

export interface LessonProgressExport {
  lessonId: string;
  part: number;
  durationSeconds: number;
  maxPositionSeconds: number;
  watchedSeconds: number;
  lastReportedAt: string;
  createdAt: string;
  updatedAt: string;
}

/** Una clase que el alumno marcó como vista. La marca va aparte de lo reproducido */
export interface SeenMarkExport {
  lessonId: string;
}

export interface QuizAttemptExport {
  id: string;
  quizId: string;
  submittedAt: string;
  elapsedSeconds: number | null;
  late: boolean;
  score: number | null;
  correctCount: number;
  gradedCount: number;
  openCount: number;
}

/** Con la base de antes no trae título, horas, color ni hecho, porque ahí no existen */
export type StudentDateExport = CalendarDate | StudentDate;

export interface CourseCloudExport {
  orders: CourseExportPart<MyOrder[]>;
  /** Solo los accesos vigentes, que son los que el alumno lee */
  access: CourseExportPart<AccessEntry[]>;
  lessonProgress: CourseExportPart<LessonProgressExport[]>;
  quizAttempts: CourseExportPart<QuizAttemptExport[]>;
  studentDates: CourseExportPart<StudentDateExport[]>;
  /** Las clases que marcó como vistas */
  seenMarks: CourseExportPart<SeenMarkExport[]>;
}

export const COURSE_EXPORT_PARTS = [
  'orders',
  'access',
  'lessonProgress',
  'quizAttempts',
  'studentDates',
  'seenMarks',
] as const;
export type CourseExportPartName = (typeof COURSE_EXPORT_PARTS)[number];

/** Tope de filas por parte. Un alumno no llega, y así una consulta nunca crece sin fin */
export const COURSE_EXPORT_ROW_LIMIT = 5000;

const PROGRESS_COLUMNS =
  'lesson_id, part, duration_seconds, max_position_seconds, watched_seconds, last_reported_at, created_at, updated_at';
const ProgressRowSchema = z.object({
  lesson_id: z.uuid(),
  part: z.number().int(),
  duration_seconds: z.number().int(),
  max_position_seconds: z.number().int(),
  watched_seconds: z.number().int(),
  last_reported_at: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});

/** Sin answers ni results a propósito */
const ATTEMPT_COLUMNS =
  'id, quiz_id, submitted_at, elapsed_seconds, late, score, correct_count, graded_count, open_count';
const AttemptRowSchema = z.object({
  id: z.uuid(),
  quiz_id: z.uuid(),
  submitted_at: z.string(),
  elapsed_seconds: z.number().int().nullable(),
  late: z.boolean(),
  // numeric llega como número o como texto según el cliente
  score: z.union([z.number(), z.string()]).nullable(),
  correct_count: z.number().int(),
  graded_count: z.number().int(),
  open_count: z.number().int(),
});

const unavailable = (reason: CourseExportFailure) => ({ status: 'unavailable', reason }) as const;

/** El archivo cuando la nube no contestó. Todas las partes faltan por la misma razón */
export function courseExportUnavailable(reason: CourseExportFailure): CourseCloudExport {
  return {
    orders: unavailable(reason),
    access: unavailable(reason),
    lessonProgress: unavailable(reason),
    quizAttempts: unavailable(reason),
    studentDates: unavailable(reason),
    seenMarks: unavailable(reason),
  };
}

async function sessionUserId(cloud: SupabaseClient): Promise<string | null> {
  try {
    const { data } = await cloud.auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

async function part<T>(run: () => Promise<CourseExportPart<T>>): Promise<CourseExportPart<T>> {
  try {
    return await run();
  } catch {
    return unavailable('network');
  }
}

async function exportOrders(cloud: SupabaseClient): Promise<CourseExportPart<MyOrder[]>> {
  const result = await loadMyOrders(cloud);
  return result.ok ? { status: 'included', data: result.orders } : unavailable(result.reason);
}

async function exportAccess(cloud: SupabaseClient): Promise<CourseExportPart<AccessEntry[]>> {
  const result = await loadMyAccess(cloud);
  return result.ok ? { status: 'included', data: result.access } : unavailable(result.reason);
}

async function exportLessonProgress(
  cloud: SupabaseClient,
  userId: string,
): Promise<CourseExportPart<LessonProgressExport[]>> {
  // Quien administra lee el avance de todos, por eso se pide solo la cuenta propia
  const reply = await cloud
    .from('lesson_progress')
    .select(PROGRESS_COLUMNS)
    .eq('user_id', userId)
    .order('lesson_id', { ascending: true })
    .order('part', { ascending: true })
    .limit(COURSE_EXPORT_ROW_LIMIT);
  if (reply.error) return unavailable(classifySessionError(reply.error));
  const rows = z.array(ProgressRowSchema).safeParse(reply.data);
  if (!rows.success) return unavailable('failed');
  return {
    status: 'included',
    data: rows.data.map((row) => ({
      lessonId: row.lesson_id,
      part: row.part,
      durationSeconds: row.duration_seconds,
      maxPositionSeconds: row.max_position_seconds,
      watchedSeconds: row.watched_seconds,
      lastReportedAt: row.last_reported_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  };
}

function scoreOf(raw: number | string | null): number | null {
  if (raw === null) return null;
  const value = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(value) ? value : null;
}

async function exportQuizAttempts(
  cloud: SupabaseClient,
  userId: string,
): Promise<CourseExportPart<QuizAttemptExport[]>> {
  // Quien administra un cuestionario lee los intentos de todos, por eso se pide solo la cuenta propia
  const reply = await cloud
    .from('quiz_attempts')
    .select(ATTEMPT_COLUMNS)
    .eq('user_id', userId)
    .order('submitted_at', { ascending: false })
    .limit(COURSE_EXPORT_ROW_LIMIT);
  if (reply.error) return unavailable(classifySessionError(reply.error));
  const rows = z.array(AttemptRowSchema).safeParse(reply.data);
  if (!rows.success) return unavailable('failed');
  return {
    status: 'included',
    data: rows.data.map((row) => ({
      id: row.id,
      quizId: row.quiz_id,
      submittedAt: row.submitted_at,
      elapsedSeconds: row.elapsed_seconds,
      late: row.late,
      score: scoreOf(row.score),
      correctCount: row.correct_count,
      gradedCount: row.graded_count,
      openCount: row.open_count,
    })),
  };
}

/** Lo que da la tabla cuando la función está apagada. La seguridad por fila la deja leer solo a su dueño */
const DateRowSchema = z.object({
  id: z.uuid(),
  kind: StudentDateKindSchema,
  subject_id: z.uuid().nullable(),
  subjects: z.object({ title: z.string() }).nullable(),
  day: z.string(),
  note: z.string(),
  is_private: z.boolean(),
});

async function exportStudentDates(
  cloud: SupabaseClient,
  userId: string,
): Promise<CourseExportPart<StudentDateExport[]>> {
  const calendar = await loadCalendarDatesExport(cloud);
  if (calendar !== 'missing') {
    return calendar.ok
      ? { status: 'included', data: calendar.dates.slice(0, COURSE_EXPORT_ROW_LIMIT) }
      : unavailable(calendar.reason === 'unavailable' ? 'failed' : calendar.reason);
  }
  // La base todavía no tiene el calendario nuevo. Entonces tampoco hay pendientes, y se usa lo de antes
  const result = await loadMyStudentDates(cloud);
  if (result.ok) return { status: 'included', data: [...result.dates] };
  if (result.reason !== 'unavailable') return unavailable(result.reason);
  // Con la bandera apagada la función no contesta, pero las fechas guardadas siguen siendo del alumno y van en su archivo
  const reply = await cloud
    .from('student_dates')
    .select('id, kind, subject_id, day, note, is_private, subjects(title)')
    .eq('user_id', userId)
    .order('day', { ascending: true })
    .limit(COURSE_EXPORT_ROW_LIMIT);
  if (reply.error) {
    // Un servidor que todavía no tiene la tabla tampoco tiene fechas, así que no falta nada
    return reply.error.code === 'PGRST205' || reply.error.code === '42P01'
      ? { status: 'included', data: [] }
      : unavailable(classifySessionError(reply.error));
  }
  const rows = z.array(DateRowSchema).safeParse(reply.data);
  if (!rows.success) return unavailable('failed');
  return {
    status: 'included',
    data: rows.data.map((row) => ({
      id: row.id,
      kind: row.kind,
      subjectId: row.subject_id,
      subjectTitle: row.subjects?.title ?? null,
      day: row.day,
      note: row.note,
      isPrivate: row.is_private,
    })),
  };
}

async function exportSeenMarks(cloud: SupabaseClient): Promise<CourseExportPart<SeenMarkExport[]>> {
  // Pregunta aunque una pantalla haya visto hace poco que la función no contestaba. Ese recuerdo es para no preguntar
  // en cada pantalla, y aquí callaría marcas que sí existen
  const result = await loadMyLessonProgress(cloud, Date.now, { fresh: true });
  if (!result.ok) {
    // La base ya tiene la función (20270121000009_lesson_seen_marks.sql). Si no la encuentra fue algo pasajero, como
    // una recarga del esquema de PostgREST, así que el archivo dice que faltó esta parte y no que no hay marcas
    return unavailable(result.reason === 'unavailable' ? 'failed' : result.reason);
  }
  const marks = [...result.progress.values()]
    .filter((entry) => entry.seenMarked)
    .map((entry) => ({ lessonId: entry.lessonId }))
    .sort((a, b) => a.lessonId.localeCompare(b.lessonId));
  return { status: 'included', data: marks.slice(0, COURSE_EXPORT_ROW_LIMIT) };
}

/** Lo de los cursos del alumno que tiene la sesión abierta. Cada parte por separado */
export async function exportMyCourseData(cloud: SupabaseClient): Promise<CourseCloudExport> {
  const userId = await sessionUserId(cloud);
  if (userId === null) return courseExportUnavailable('unauthorized');
  const [orders, access, lessonProgress, quizAttempts, studentDates, seenMarks] = await Promise.all(
    [
      part(() => exportOrders(cloud)),
      part(() => exportAccess(cloud)),
      part(() => exportLessonProgress(cloud, userId)),
      part(() => exportQuizAttempts(cloud, userId)),
      part(() => exportStudentDates(cloud, userId)),
      part(() => exportSeenMarks(cloud)),
    ],
  );
  return { orders, access, lessonProgress, quizAttempts, studentDates, seenMarks };
}
