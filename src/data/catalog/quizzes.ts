// Cuestionarios de curso (C3). Tres funciones del servidor, todas con sesión, dispositivo activo y acceso
// vigente. lesson_quizzes lista los de una clase. quiz_for_attempt trae las preguntas SIN la correcta ni la
// explicación. submit_quiz_attempt califica en el servidor y solo entonces devuelve la correcta y la explicación.
// El navegador nunca lee las tablas de preguntas. Todo lo que llega del servidor se valida con zod, y una
// respuesta que no se entiende es un fallo común
//
// El historial del alumno sale de otras dos funciones, que solo leen (20270121000002_my_quiz_attempts.sql).
// quiz_overview pinta la pantalla de inicio sin abrir el intento, y my_quiz_grades las calificaciones de un curso.
// Ninguna trae respuestas, solo fecha, calificación y conteos. Mientras la base no tenga esa migración, la pantalla de
// inicio lee la vitrina de quizzes y los intentos propios con las reglas por fila de siempre, y las calificaciones por
// curso contestan unavailable
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { classifySessionError } from './rpcError';

export type QuizFailure = 'no_access' | 'device' | 'unauthorized' | 'failed';
export type SubmitFailure = QuizFailure | 'no_start' | 'already_submitted' | 'rate_limited' | 'invalid';

export type QuizScope = 'lesson' | 'block' | 'subject';
export type QuizKind = 'single' | 'multiple' | 'true_false' | 'fill_blank';

export interface QuizListItem {
  id: string;
  title: string;
  scope: QuizScope;
  timeLimitSeconds: number | null;
  questionCount: number;
  status: 'draft' | 'published' | 'hidden';
}

export interface QuizOption {
  id: string;
  text: string;
}

export interface QuizQuestion {
  id: string;
  kind: QuizKind;
  prompt: string;
  options: QuizOption[];
  /** false en una pregunta de completar sin respuesta guardada. Se contesta y no cuenta para la nota */
  graded: boolean;
}

export interface OpenedQuiz {
  id: string;
  title: string;
  timeLimitSeconds: number | null;
  /** Inicio del intento, solo en cuestionarios con tiempo. Se manda de vuelta al enviar */
  attemptId: string | null;
  secondsLeft: number | null;
  questions: QuizQuestion[];
}

/** Lo contestado. Una opción (una correcta y verdadero o falso), una lista de opciones o un texto. Lo vacío no se manda */
export type QuizAnswer = string | string[];
export type QuizAnswers = Record<string, QuizAnswer>;

export type QuestionStatus = 'correct' | 'incorrect' | 'unanswered' | 'open';

export interface QuestionResult {
  questionId: string;
  status: QuestionStatus;
  /** Ids de opción o respuestas aceptadas. null en una pregunta abierta */
  correct: string[] | null;
  explanation: string;
}

export interface QuizResult {
  attemptId: string;
  /** Porcentaje de las calificadas. null si no hubo ninguna */
  score: number | null;
  correctCount: number;
  gradedCount: number;
  openCount: number;
  late: boolean;
  results: QuestionResult[];
}

export type LessonQuizzesResult =
  { ok: true; items: QuizListItem[] } | { ok: false; reason: QuizFailure };
export type OpenQuizResult = { ok: true; quiz: OpenedQuiz } | { ok: false; reason: QuizFailure };
export type SubmitQuizResult = { ok: true; result: QuizResult } | { ok: false; reason: SubmitFailure };

/** Un intento ya enviado, como sale en el historial. Sin respuestas */
export interface QuizAttemptSummary {
  id: string;
  /** Fecha ISO del envío */
  submittedAt: string;
  /** Porcentaje de 0 a 100. null si no tenía preguntas calificadas */
  score: number | null;
  correctCount: number;
  gradedCount: number;
  openCount: number;
  late: boolean;
}

/** Lo que pinta la pantalla de inicio de un cuestionario. Pedirlo no abre el intento ni arranca el reloj */
export interface QuizOverview {
  /** null si la base todavía no tiene quiz_overview y la vitrina no muestra este cuestionario (escondido) */
  quiz: {
    id: string;
    title: string;
    timeLimitSeconds: number | null;
    questionCount: number;
  } | null;
  /** El curso (bloque) al que pertenece, para llegar a Mis calificaciones. null si no se sabe */
  course: { id: string; title: string } | null;
  /** El intento con tiempo que ya está corriendo en el servidor, si lo hay */
  open: { attemptId: string; secondsLeft: number } | null;
  attemptCount: number;
  bestScore: number | null;
  /** Del más reciente al más viejo */
  attempts: QuizAttemptSummary[];
  /** false si los intentos no se pudieron leer. La pantalla usa entonces el último resultado de este dispositivo */
  historyLoaded: boolean;
  /** La cuenta que lo pidió, para guardar las respuestas a medias por cuenta */
  accountId: string | null;
  /** server es quiz_overview. direct es la lectura de respaldo, mientras la base no tenga la migración */
  source: 'server' | 'direct';
}

export interface QuizGradeItem {
  id: string;
  title: string;
  scope: QuizScope;
  lessonId: string | null;
  lessonTitle: string | null;
  questionCount: number;
  timeLimitSeconds: number | null;
  /** false si hoy ya no lo puede abrir. Sus calificaciones se siguen viendo */
  canOpen: boolean;
  attemptCount: number;
  bestScore: number | null;
  lastScore: number | null;
  lastAt: string | null;
  attempts: QuizAttemptSummary[];
}

export interface QuizGrades {
  course: { id: string; title: string; subjectTitle: string };
  quizzes: QuizGradeItem[];
}

/** unavailable es que la base todavía no tiene my_quiz_grades */
export type QuizGradesFailure = QuizFailure | 'unavailable';

export type QuizOverviewResult =
  { ok: true; overview: QuizOverview } | { ok: false; reason: QuizFailure };
export type QuizGradesResult =
  { ok: true; grades: QuizGrades } | { ok: false; reason: QuizGradesFailure };

const Failed = <T extends string>(reasons: readonly [T, ...T[]]) =>
  z.object({ ok: z.literal(false), reason: z.enum(reasons) });

const ListSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    items: z.array(
      z.object({
        id: z.uuid(),
        title: z.string(),
        scope: z.enum(['lesson', 'block', 'subject']),
        time_limit_seconds: z.int().min(1).nullable(),
        question_count: z.int().min(0),
        status: z.enum(['draft', 'published', 'hidden']),
      }),
    ),
  }),
  Failed(['no_access', 'device']),
]);

const QuestionSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['single', 'multiple', 'true_false', 'fill_blank']),
  prompt: z.string(),
  options: z.array(z.object({ id: z.string(), text: z.string() })),
  graded: z.boolean(),
});
const OpenSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    quiz: z.object({ id: z.uuid(), title: z.string(), time_limit_seconds: z.int().min(1).nullable() }),
    attempt_id: z.uuid().nullable(),
    seconds_left: z.int().min(0).nullable(),
    questions: z.array(QuestionSchema),
  }),
  Failed(['no_access', 'device']),
]);

const SubmitSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    attempt_id: z.uuid(),
    score: z.number().min(0).max(100).nullable(),
    correct_count: z.int().min(0),
    graded_count: z.int().min(0),
    open_count: z.int().min(0),
    late: z.boolean(),
    results: z.array(
      z.object({
        question_id: z.uuid(),
        status: z.enum(['correct', 'incorrect', 'unanswered', 'open']),
        correct: z.array(z.string()).nullable(),
        explanation: z.string(),
      }),
    ),
  }),
  Failed(['no_access', 'device', 'no_start', 'already_submitted', 'rate_limited']),
]);

const Score = z.number().min(0).max(100).nullable();
const AttemptSchema = z.object({
  id: z.uuid(),
  submitted_at: z.string().min(1),
  score: Score,
  correct_count: z.int().min(0),
  graded_count: z.int().min(0),
  open_count: z.int().min(0),
  late: z.boolean(),
});
type AttemptRow = z.infer<typeof AttemptSchema>;

const OverviewSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    quiz: z.object({
      id: z.uuid(),
      title: z.string(),
      time_limit_seconds: z.int().min(1).nullable(),
      question_count: z.int().min(0),
    }),
    course: z.object({ id: z.uuid(), title: z.string() }).nullable(),
    open: z.object({ attempt_id: z.uuid(), seconds_left: z.int().min(0) }).nullable(),
    attempt_count: z.int().min(0),
    best_score: Score,
    attempts: z.array(AttemptSchema),
  }),
  Failed(['no_access', 'device']),
]);

const GradesSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    course: z.object({ id: z.uuid(), title: z.string(), subject_title: z.string() }),
    quizzes: z.array(
      z.object({
        id: z.uuid(),
        title: z.string(),
        scope: z.enum(['lesson', 'block', 'subject']),
        lesson_id: z.uuid().nullable(),
        lesson_title: z.string().nullable(),
        question_count: z.int().min(0),
        time_limit_seconds: z.int().min(1).nullable(),
        can_open: z.boolean(),
        attempt_count: z.int().min(0),
        best_score: Score,
        last_score: Score,
        last_at: z.string().min(1).nullable(),
        attempts: z.array(AttemptSchema),
      }),
    ),
  }),
  Failed(['no_access', 'device']),
]);

/** La fila de la vitrina de quizzes, en la lectura de respaldo */
const ShowcaseSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  time_limit_seconds: z.int().min(1).nullable(),
  question_count: z.int().min(0),
});

/** Solo fecha, calificación y conteos. Nunca answers ni results */
const ATTEMPT_COLUMNS = 'id, submitted_at, score, correct_count, graded_count, open_count, late';
/** Los intentos que trae la pantalla de inicio, igual que quiz_overview */
const HISTORY_LIMIT = 30;

function toAttempt(row: AttemptRow): QuizAttemptSummary {
  return {
    id: row.id,
    submittedAt: row.submitted_at,
    score: row.score,
    correctCount: row.correct_count,
    gradedCount: row.graded_count,
    openCount: row.open_count,
    late: row.late,
  };
}

/** PostgREST contesta PGRST202 (y 404) cuando la base no tiene la función. Pasa mientras no se aplique la migración */
function isMissingFunction(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, status } = error as { code?: unknown; status?: unknown };
  return code === 'PGRST202' || code === '42883' || status === 404;
}

/** La cuenta de la sesión, leída del cliente sin ir a la red. null sin sesión */
async function sessionAccountId(cloud: SupabaseClient): Promise<string | null> {
  try {
    const { data } = await cloud.auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

/** Aquí 42501 es que no hay sesión, porque la función contesta el dispositivo con la razón device */
function failureOf(error: unknown): QuizFailure {
  const failure = classifySessionError(error);
  return failure === 'device' ? 'unauthorized' : failure;
}

export async function loadLessonQuizzes(
  cloud: SupabaseClient,
  lessonId: string,
): Promise<LessonQuizzesResult> {
  try {
    const reply = await cloud.rpc('lesson_quizzes', { p_lesson: lessonId });
    if (reply.error) return { ok: false, reason: failureOf(reply.error) };
    const parsed = ListSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    if (!parsed.data.ok) return { ok: false, reason: parsed.data.reason };
    return {
      ok: true,
      items: parsed.data.items.map((item) => ({
        id: item.id,
        title: item.title,
        scope: item.scope,
        timeLimitSeconds: item.time_limit_seconds,
        questionCount: item.question_count,
        status: item.status,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Abre un cuestionario. Con tiempo límite, el servidor abre o retoma el inicio del intento */
export async function openQuiz(cloud: SupabaseClient, quizId: string): Promise<OpenQuizResult> {
  try {
    const reply = await cloud.rpc('quiz_for_attempt', { p_quiz: quizId });
    if (reply.error) return { ok: false, reason: failureOf(reply.error) };
    const parsed = OpenSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    if (!parsed.data.ok) return { ok: false, reason: parsed.data.reason };
    const { quiz, attempt_id, seconds_left, questions } = parsed.data;
    return {
      ok: true,
      quiz: {
        id: quiz.id,
        title: quiz.title,
        timeLimitSeconds: quiz.time_limit_seconds,
        attemptId: attempt_id,
        secondsLeft: seconds_left,
        questions,
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Manda las respuestas, sin lo vacío. El servidor califica. 22023 es que la forma de las respuestas no era válida */
export async function submitQuiz(
  cloud: SupabaseClient,
  quizId: string,
  answers: QuizAnswers,
  attemptId: string | null,
): Promise<SubmitQuizResult> {
  try {
    const reply = await cloud.rpc('submit_quiz_attempt', {
      p_quiz: quizId,
      p_answers: answers,
      p_attempt: attemptId,
    });
    if (reply.error) {
      const code = (reply.error as { code?: unknown }).code;
      return { ok: false, reason: code === '22023' ? 'invalid' : failureOf(reply.error) };
    }
    const parsed = SubmitSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    if (!parsed.data.ok) return { ok: false, reason: parsed.data.reason };
    const data = parsed.data;
    return {
      ok: true,
      result: {
        attemptId: data.attempt_id,
        score: data.score,
        correctCount: data.correct_count,
        gradedCount: data.graded_count,
        openCount: data.open_count,
        late: data.late,
        results: data.results.map((r) => ({
          questionId: r.question_id,
          status: r.status,
          correct: r.correct,
          explanation: r.explanation,
        })),
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/**
 * Respaldo de la pantalla de inicio mientras la base no tenga quiz_overview. Lee la vitrina del cuestionario y los
 * intentos propios con las reglas por fila que ya existen. No sabe si hay un intento con tiempo corriendo ni revisa el
 * acceso, eso lo dice quiz_for_attempt al dar Empezar. Un cuestionario escondido no sale en la vitrina
 */
async function loadQuizOverviewDirect(
  cloud: SupabaseClient,
  quizId: string,
  accountId: string | null,
): Promise<QuizOverviewResult> {
  if (accountId === null) return { ok: false, reason: 'unauthorized' };
  const [showcase, history] = await Promise.all([
    cloud
      .from('quizzes')
      .select('id, title, time_limit_seconds, question_count')
      .eq('id', quizId)
      .maybeSingle(),
    // Quien administra un cuestionario lee los intentos de todos, por eso se pide solo la cuenta propia
    cloud
      .from('quiz_attempts')
      .select(ATTEMPT_COLUMNS)
      .eq('quiz_id', quizId)
      .eq('user_id', accountId)
      .order('submitted_at', { ascending: false })
      .limit(HISTORY_LIMIT),
  ]);
  const quiz = showcase.error ? null : ShowcaseSchema.safeParse(showcase.data);
  const rows = history.error ? null : z.array(AttemptSchema).safeParse(history.data);
  const attempts = rows?.success ? rows.data.map(toAttempt) : [];
  const scores = attempts.flatMap((attempt) => (attempt.score === null ? [] : [attempt.score]));
  return {
    ok: true,
    overview: {
      quiz: quiz?.success
        ? {
            id: quiz.data.id,
            title: quiz.data.title,
            timeLimitSeconds: quiz.data.time_limit_seconds,
            questionCount: quiz.data.question_count,
          }
        : null,
      course: null,
      open: null,
      attemptCount: attempts.length,
      bestScore: scores.length > 0 ? Math.max(...scores) : null,
      attempts,
      historyLoaded: rows?.success === true,
      accountId,
      source: 'direct',
    },
  };
}

/**
 * Lo que pinta la pantalla de inicio. No abre el intento ni arranca el reloj. lessonId es la clase desde la que se
 * abrió, y solo sirve para saber el curso de un cuestionario de toda la materia
 */
export async function loadQuizOverview(
  cloud: SupabaseClient,
  quizId: string,
  lessonId?: string | null,
): Promise<QuizOverviewResult> {
  try {
    const accountId = await sessionAccountId(cloud);
    const reply = await cloud.rpc('quiz_overview', {
      p_quiz: quizId,
      ...(lessonId ? { p_lesson: lessonId } : {}),
    });
    if (reply.error) {
      if (isMissingFunction(reply.error)) return await loadQuizOverviewDirect(cloud, quizId, accountId);
      return { ok: false, reason: failureOf(reply.error) };
    }
    const parsed = OverviewSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    if (!parsed.data.ok) return { ok: false, reason: parsed.data.reason };
    const data = parsed.data;
    return {
      ok: true,
      overview: {
        quiz: {
          id: data.quiz.id,
          title: data.quiz.title,
          timeLimitSeconds: data.quiz.time_limit_seconds,
          questionCount: data.quiz.question_count,
        },
        course: data.course,
        open: data.open
          ? { attemptId: data.open.attempt_id, secondsLeft: data.open.seconds_left }
          : null,
        attemptCount: data.attempt_count,
        bestScore: data.best_score,
        attempts: data.attempts.map(toAttempt),
        historyLoaded: true,
        accountId,
        source: 'server',
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Mis calificaciones de un curso (un bloque). Sin la migración en la base contesta unavailable */
export async function loadQuizGrades(
  cloud: SupabaseClient,
  blockId: string,
): Promise<QuizGradesResult> {
  try {
    const reply = await cloud.rpc('my_quiz_grades', { p_block: blockId });
    if (reply.error) {
      return {
        ok: false,
        reason: isMissingFunction(reply.error) ? 'unavailable' : failureOf(reply.error),
      };
    }
    const parsed = GradesSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    if (!parsed.data.ok) return { ok: false, reason: parsed.data.reason };
    const { course, quizzes } = parsed.data;
    return {
      ok: true,
      grades: {
        course: { id: course.id, title: course.title, subjectTitle: course.subject_title },
        quizzes: quizzes.map((item) => ({
          id: item.id,
          title: item.title,
          scope: item.scope,
          lessonId: item.lesson_id,
          lessonTitle: item.lesson_title,
          questionCount: item.question_count,
          timeLimitSeconds: item.time_limit_seconds,
          canOpen: item.can_open,
          attemptCount: item.attempt_count,
          bestScore: item.best_score,
          lastScore: item.last_score,
          lastAt: item.last_at,
          attempts: item.attempts.map(toAttempt),
        })),
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
