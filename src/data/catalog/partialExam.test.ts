import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { loadExamBlocks, loadExamOverview, startExam, submitExam } from './partialExam';

const BLOCK = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const LESSON = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const Q1 = '5f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const ATTEMPT = '7f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

const rpcCloud = (result: { data?: unknown; error?: unknown } | Error) => {
  const rpc = vi.fn(() =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
  );
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
};

const BLOCK_ROW = { id: BLOCK, title: 'Renal', subject_title: 'Fisiología' };

const STARTED = {
  ok: true,
  resumed: false,
  attempt: {
    id: ATTEMPT,
    question_count: 1,
    seconds_per_question: 75,
    time_limit_seconds: 75,
    seconds_left: 74,
  },
  block: BLOCK_ROW,
  lessons: [{ id: LESSON, title: 'Glomérulo', position: 1 }],
  questions: [
    {
      id: Q1,
      lesson_id: LESSON,
      kind: 'single',
      prompt: '¿Cuál?',
      options: [
        { id: 'a', text: 'Uno' },
        { id: 'b', text: 'Dos' },
      ],
    },
  ],
};

const SUBMITTED = {
  ok: true,
  attempt_id: ATTEMPT,
  status: 'submitted',
  submitted_at: '2027-01-05T10:00:00Z',
  question_count: 1,
  correct_count: 0,
  graded_count: 1,
  open_count: 0,
  repeated: false,
  by_lesson: [{ lesson_id: LESSON, title: 'Glomérulo', position: 1, correct: 0, graded: 1 }],
  review: [
    {
      question_id: Q1,
      lesson_id: LESSON,
      kind: 'single',
      prompt: '¿Cuál?',
      options: [
        { id: 'a', text: 'Uno' },
        { id: 'b', text: 'Dos' },
      ],
      status: 'incorrect',
      answer: 'a',
      correct: ['b'],
      explanation: 'Porque sí.',
    },
  ],
};

describe('loadExamBlocks', () => {
  it('pide la lista y la traduce', async () => {
    const { cloud, rpc } = rpcCloud({
      data: {
        ok: true,
        items: [{ block_id: BLOCK, title: 'Renal', subject_title: 'Fisiología', available: 12 }],
      },
      error: null,
    });
    expect(await loadExamBlocks(cloud)).toEqual({
      ok: true,
      items: [{ blockId: BLOCK, title: 'Renal', subjectTitle: 'Fisiología', available: 12 }],
    });
    expect(rpc).toHaveBeenCalledWith('partial_exam_blocks');
  });

  it('sin la función en la base dice missing, y lo raro es un fallo', async () => {
    const missing = rpcCloud({ data: null, error: { code: 'PGRST202', message: 'Could not find' } });
    expect(await loadExamBlocks(missing.cloud)).toEqual({ ok: false, reason: 'missing' });
    const odd = rpcCloud({ data: { ok: true, items: 'x' }, error: null });
    expect(await loadExamBlocks(odd.cloud)).toEqual({ ok: false, reason: 'failed' });
    const thrown = rpcCloud(new Error('red'));
    expect(await loadExamBlocks(thrown.cloud)).toEqual({ ok: false, reason: 'failed' });
    const device = rpcCloud({ data: { ok: false, reason: 'device' }, error: null });
    expect(await loadExamBlocks(device.cloud)).toEqual({ ok: false, reason: 'device' });
    const noSession = rpcCloud({ data: null, error: { code: '42501', message: 'sin sesión' } });
    expect(await loadExamBlocks(noSession.cloud)).toEqual({ ok: false, reason: 'unauthorized' });
  });
});

describe('loadExamOverview', () => {
  it('trae el intento abierto y el historial', async () => {
    const { cloud, rpc } = rpcCloud({
      data: {
        ok: true,
        block: BLOCK_ROW,
        seconds_per_question: 75,
        max_questions: 60,
        available: 30,
        open: { attempt_id: ATTEMPT, question_count: 10, seconds_left: 300 },
        history: [
          {
            attempt_id: ATTEMPT,
            status: 'expired',
            started_at: '2027-01-05T09:00:00Z',
            submitted_at: '2027-01-05T09:20:00Z',
            question_count: 10,
            correct_count: 0,
            graded_count: 10,
          },
        ],
      },
      error: null,
    });
    const result = await loadExamOverview(cloud, BLOCK);
    expect(rpc).toHaveBeenCalledWith('my_partial_exams', { p_block: BLOCK });
    expect(result).toMatchObject({
      ok: true,
      overview: {
        block: { id: BLOCK, title: 'Renal', subjectTitle: 'Fisiología' },
        available: 30,
        open: { attemptId: ATTEMPT, questionCount: 10, secondsLeft: 300 },
        history: [{ status: 'expired', correctCount: 0, questionCount: 10 }],
      },
    });
  });

  it('entiende sin acceso', async () => {
    const { cloud } = rpcCloud({ data: { ok: false, reason: 'no_access' }, error: null });
    expect(await loadExamOverview(cloud, BLOCK)).toEqual({ ok: false, reason: 'no_access' });
  });
});

describe('startExam', () => {
  it('manda el bloque y cuántas, y trae las preguntas sin la correcta', async () => {
    const { cloud, rpc } = rpcCloud({ data: STARTED, error: null });
    const result = await startExam(cloud, BLOCK, 20);
    expect(rpc).toHaveBeenCalledWith('start_partial_exam', { p_block: BLOCK, p_count: 20 });
    expect(result).toMatchObject({
      ok: true,
      exam: { attemptId: ATTEMPT, secondsLeft: 74, questions: [{ id: Q1, lessonId: LESSON }] },
    });
    expect(JSON.stringify(result)).not.toMatch(/correct|explanation/);
  });

  it('entiende sin preguntas y el tope', async () => {
    for (const reason of ['no_questions', 'rate_limited', 'no_access', 'device'] as const) {
      const { cloud } = rpcCloud({ data: { ok: false, reason }, error: null });
      expect(await startExam(cloud, BLOCK, null)).toEqual({ ok: false, reason });
    }
  });
});

describe('submitExam', () => {
  it('manda el intento y las respuestas, y trae la revisión', async () => {
    const { cloud, rpc } = rpcCloud({ data: SUBMITTED, error: null });
    const result = await submitExam(cloud, ATTEMPT, { [Q1]: 'a' });
    expect(rpc).toHaveBeenCalledWith('submit_partial_exam', {
      p_attempt: ATTEMPT,
      p_answers: { [Q1]: 'a' },
    });
    expect(result).toMatchObject({
      ok: true,
      result: {
        correctCount: 0,
        gradedCount: 1,
        byLesson: [{ lessonId: LESSON, correct: 0, graded: 1 }],
        review: [{ questionId: Q1, status: 'incorrect', answer: 'a', correct: ['b'] }],
      },
    });
  });

  it('22023 es una forma inválida', async () => {
    const { cloud } = rpcCloud({ data: null, error: { code: '22023', message: 'forma' } });
    expect(await submitExam(cloud, ATTEMPT, {})).toEqual({ ok: false, reason: 'invalid' });
  });
});
