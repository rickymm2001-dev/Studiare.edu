// Simulador de parcial (docs/SIMULADOR_DE_PARCIAL.md). Cuatro funciones del servidor, todas con sesión, dispositivo
// activo y acceso vigente al bloque. partial_exam_blocks lista los bloques que se pueden simular. my_partial_exams trae
// el intento abierto y el historial. start_partial_exam arma (o retoma) el simulador y trae las preguntas SIN la correcta
// ni la explicación. submit_partial_exam califica en el servidor y solo entonces devuelve la correcta y la explicación.
// Todo lo que llega se valida con zod. Una respuesta que no se entiende es un fallo común. Si la base todavía no tiene
// las funciones (PGRST202), el fallo es missing, para que la pantalla lo diga claro sin romperse
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { classifySessionError } from './rpcError';

export type ExamFailure = 'no_access' | 'device' | 'unauthorized' | 'missing' | 'failed';
export type StartFailure = ExamFailure | 'no_questions' | 'rate_limited';
export type SubmitExamFailure = ExamFailure | 'invalid';

export type ExamQuestionKind = 'single' | 'multiple' | 'true_false' | 'fill_blank';
export type ExamAnswer = string | string[];
export type ExamAnswers = Record<string, ExamAnswer>;
export type ExamQuestionStatus = 'correct' | 'incorrect' | 'unanswered' | 'open';

export interface ExamBlockItem {
  blockId: string;
  title: string;
  subjectTitle: string;
  available: number;
}

export interface ExamBlock {
  id: string;
  title: string;
  subjectTitle: string;
}

export interface ExamHistoryItem {
  attemptId: string;
  status: 'submitted' | 'expired';
  startedAt: string;
  submittedAt: string;
  questionCount: number;
  correctCount: number;
  gradedCount: number;
}

export interface ExamOverview {
  block: ExamBlock;
  secondsPerQuestion: number;
  maxQuestions: number;
  available: number;
  open: { attemptId: string; questionCount: number; secondsLeft: number } | null;
  history: ExamHistoryItem[];
}

export interface ExamOption {
  id: string;
  text: string;
}

export interface ExamQuestion {
  id: string;
  lessonId: string;
  kind: ExamQuestionKind;
  prompt: string;
  options: ExamOption[];
}

export interface ExamLesson {
  id: string;
  title: string;
  position: number;
}

export interface StartedExam {
  attemptId: string;
  resumed: boolean;
  questionCount: number;
  secondsPerQuestion: number;
  timeLimitSeconds: number;
  secondsLeft: number;
  block: ExamBlock;
  lessons: ExamLesson[];
  questions: ExamQuestion[];
}

export interface ExamReviewItem {
  questionId: string;
  lessonId: string;
  kind: ExamQuestionKind;
  prompt: string;
  options: ExamOption[];
  status: ExamQuestionStatus;
  answer: ExamAnswer | null;
  /** Ids de opción o respuestas aceptadas. null en una pregunta abierta */
  correct: string[] | null;
  explanation: string;
}

export interface ExamLessonTally {
  lessonId: string;
  title: string;
  position: number;
  correct: number;
  graded: number;
}

export interface ExamResult {
  attemptId: string;
  status: 'submitted' | 'expired';
  submittedAt: string;
  questionCount: number;
  correctCount: number;
  gradedCount: number;
  openCount: number;
  /** Si el servidor ya tenía este resultado y lo devolvió sin cambiarlo */
  repeated: boolean;
  byLesson: ExamLessonTally[];
  review: ExamReviewItem[];
}

export type ExamBlocksResult = { ok: true; items: ExamBlockItem[] } | { ok: false; reason: ExamFailure };
export type ExamOverviewResult = { ok: true; overview: ExamOverview } | { ok: false; reason: ExamFailure };
export type StartExamResult = { ok: true; exam: StartedExam } | { ok: false; reason: StartFailure };
export type SubmitExamResult = { ok: true; result: ExamResult } | { ok: false; reason: SubmitExamFailure };

const Failed = <T extends string>(reasons: readonly [T, ...T[]]) =>
  z.object({ ok: z.literal(false), reason: z.enum(reasons) });

const BlockSchema = z.object({ id: z.uuid(), title: z.string(), subject_title: z.string() });
const OptionSchema = z.object({ id: z.string(), text: z.string() });
const KindSchema = z.enum(['single', 'multiple', 'true_false', 'fill_blank']);
const AnswerSchema = z.union([z.string(), z.array(z.string())]);

const BlocksSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    items: z.array(
      z.object({
        block_id: z.uuid(),
        title: z.string(),
        subject_title: z.string(),
        available: z.int().min(0),
      }),
    ),
  }),
  Failed(['device']),
]);

const OverviewSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    block: BlockSchema,
    seconds_per_question: z.int().min(1),
    max_questions: z.int().min(1),
    available: z.int().min(0),
    open: z
      .object({
        attempt_id: z.uuid(),
        question_count: z.int().min(1),
        seconds_left: z.int().min(0),
      })
      .nullable(),
    history: z.array(
      z.object({
        attempt_id: z.uuid(),
        status: z.enum(['submitted', 'expired']),
        started_at: z.string(),
        submitted_at: z.string(),
        question_count: z.int().min(0),
        correct_count: z.int().min(0),
        graded_count: z.int().min(0),
      }),
    ),
  }),
  Failed(['no_access', 'device']),
]);

const StartSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    resumed: z.boolean(),
    attempt: z.object({
      id: z.uuid(),
      question_count: z.int().min(1),
      seconds_per_question: z.int().min(1),
      time_limit_seconds: z.int().min(1),
      seconds_left: z.int().min(0),
    }),
    block: BlockSchema,
    lessons: z.array(z.object({ id: z.uuid(), title: z.string(), position: z.int() })),
    questions: z.array(
      z.object({
        id: z.uuid(),
        lesson_id: z.uuid(),
        kind: KindSchema,
        prompt: z.string(),
        options: z.array(OptionSchema),
      }),
    ),
  }),
  Failed(['no_access', 'device', 'no_questions', 'rate_limited']),
]);

const SubmitSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    attempt_id: z.uuid(),
    status: z.enum(['submitted', 'expired']),
    submitted_at: z.string(),
    question_count: z.int().min(0),
    correct_count: z.int().min(0),
    graded_count: z.int().min(0),
    open_count: z.int().min(0),
    repeated: z.boolean(),
    by_lesson: z.array(
      z.object({
        lesson_id: z.uuid(),
        title: z.string(),
        position: z.int(),
        correct: z.int().min(0),
        graded: z.int().min(0),
      }),
    ),
    review: z.array(
      z.object({
        question_id: z.uuid(),
        lesson_id: z.uuid(),
        kind: KindSchema,
        prompt: z.string(),
        options: z.array(OptionSchema),
        status: z.enum(['correct', 'incorrect', 'unanswered', 'open']),
        answer: AnswerSchema.nullable(),
        correct: z.array(z.string()).nullable(),
        explanation: z.string(),
      }),
    ),
  }),
  Failed(['no_access', 'device']),
]);

/** PostgREST contesta PGRST202 (y 404) cuando la base no tiene la función. Pasa mientras no se aplique la migración */
function isMissingFunction(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, status } = error as { code?: unknown; status?: unknown };
  return code === 'PGRST202' || code === '42883' || status === 404;
}

/** Aquí 42501 es que no hay sesión, porque las funciones contestan el dispositivo con la razón device */
function failureOf(error: unknown): ExamFailure {
  if (isMissingFunction(error)) return 'missing';
  const failure = classifySessionError(error);
  return failure === 'device' ? 'unauthorized' : failure;
}

export async function loadExamBlocks(cloud: SupabaseClient): Promise<ExamBlocksResult> {
  try {
    const reply = await cloud.rpc('partial_exam_blocks');
    if (reply.error) return { ok: false, reason: failureOf(reply.error) };
    const parsed = BlocksSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    if (!parsed.data.ok) return { ok: false, reason: parsed.data.reason };
    return {
      ok: true,
      items: parsed.data.items.map((item) => ({
        blockId: item.block_id,
        title: item.title,
        subjectTitle: item.subject_title,
        available: item.available,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export async function loadExamOverview(
  cloud: SupabaseClient,
  blockId: string,
): Promise<ExamOverviewResult> {
  try {
    const reply = await cloud.rpc('my_partial_exams', { p_block: blockId });
    if (reply.error) return { ok: false, reason: failureOf(reply.error) };
    const parsed = OverviewSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    if (!parsed.data.ok) return { ok: false, reason: parsed.data.reason };
    const data = parsed.data;
    return {
      ok: true,
      overview: {
        block: { id: data.block.id, title: data.block.title, subjectTitle: data.block.subject_title },
        secondsPerQuestion: data.seconds_per_question,
        maxQuestions: data.max_questions,
        available: data.available,
        open: data.open
          ? {
              attemptId: data.open.attempt_id,
              questionCount: data.open.question_count,
              secondsLeft: data.open.seconds_left,
            }
          : null,
        history: data.history.map((item) => ({
          attemptId: item.attempt_id,
          status: item.status,
          startedAt: item.started_at,
          submittedAt: item.submitted_at,
          questionCount: item.question_count,
          correctCount: item.correct_count,
          gradedCount: item.graded_count,
        })),
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Arma el simulador. count null es todas las que haya, con el tope del servidor. Si hay uno abierto lo retoma */
export async function startExam(
  cloud: SupabaseClient,
  blockId: string,
  count: number | null,
): Promise<StartExamResult> {
  try {
    const reply = await cloud.rpc('start_partial_exam', { p_block: blockId, p_count: count });
    if (reply.error) return { ok: false, reason: failureOf(reply.error) };
    const parsed = StartSchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    if (!parsed.data.ok) return { ok: false, reason: parsed.data.reason };
    const data = parsed.data;
    return {
      ok: true,
      exam: {
        attemptId: data.attempt.id,
        resumed: data.resumed,
        questionCount: data.attempt.question_count,
        secondsPerQuestion: data.attempt.seconds_per_question,
        timeLimitSeconds: data.attempt.time_limit_seconds,
        secondsLeft: data.attempt.seconds_left,
        block: { id: data.block.id, title: data.block.title, subjectTitle: data.block.subject_title },
        lessons: data.lessons,
        questions: data.questions.map((question) => ({
          id: question.id,
          lessonId: question.lesson_id,
          kind: question.kind,
          prompt: question.prompt,
          options: question.options,
        })),
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Entrega. El servidor califica y guarda una sola vez. 22023 es que la forma de las respuestas no era válida */
export async function submitExam(
  cloud: SupabaseClient,
  attemptId: string,
  answers: ExamAnswers,
): Promise<SubmitExamResult> {
  try {
    const reply = await cloud.rpc('submit_partial_exam', { p_attempt: attemptId, p_answers: answers });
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
        status: data.status,
        submittedAt: data.submitted_at,
        questionCount: data.question_count,
        correctCount: data.correct_count,
        gradedCount: data.graded_count,
        openCount: data.open_count,
        repeated: data.repeated,
        byLesson: data.by_lesson.map((row) => ({
          lessonId: row.lesson_id,
          title: row.title,
          position: row.position,
          correct: row.correct,
          graded: row.graded,
        })),
        review: data.review.map((item) => ({
          questionId: item.question_id,
          lessonId: item.lesson_id,
          kind: item.kind,
          prompt: item.prompt,
          options: item.options,
          status: item.status,
          answer: item.answer,
          correct: item.correct,
          explanation: item.explanation,
        })),
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
