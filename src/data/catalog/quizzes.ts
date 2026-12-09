// Cuestionarios de curso (C3). Tres funciones del servidor, todas con sesión, dispositivo activo y acceso
// vigente. lesson_quizzes lista los de una clase. quiz_for_attempt trae las preguntas SIN la correcta ni la
// explicación. submit_quiz_attempt califica en el servidor y solo entonces devuelve la correcta y la explicación.
// El navegador nunca lee las tablas de preguntas. Todo lo que llega del servidor se valida con zod, y una
// respuesta que no se entiende es un fallo común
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
