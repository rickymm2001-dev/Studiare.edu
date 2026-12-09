import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { loadLessonQuizzes, openQuiz, submitQuiz } from './quizzes';

const LESSON = '3f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const QUIZ = '4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const Q1 = '5f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const Q2 = '6f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const ATTEMPT = '7f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

const rpcCloud = (result: { data?: unknown; error?: unknown } | Error) => {
  const rpc = vi.fn(() =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
  );
  return { cloud: { rpc } as unknown as SupabaseClient, rpc };
};

const LIST_ITEM = {
  id: QUIZ,
  title: 'Repaso',
  scope: 'lesson',
  time_limit_seconds: null,
  question_count: 5,
  status: 'published',
};

describe('loadLessonQuizzes', () => {
  it('pide la clase y devuelve la lista', async () => {
    const { cloud, rpc } = rpcCloud({ data: { ok: true, items: [LIST_ITEM] }, error: null });
    expect(await loadLessonQuizzes(cloud, LESSON)).toEqual({
      ok: true,
      items: [
        {
          id: QUIZ,
          title: 'Repaso',
          scope: 'lesson',
          timeLimitSeconds: null,
          questionCount: 5,
          status: 'published',
        },
      ],
    });
    expect(rpc).toHaveBeenCalledWith('lesson_quizzes', { p_lesson: LESSON });
  });

  it('entiende las razones, los errores de sesión y las respuestas raras', async () => {
    for (const reason of ['no_access', 'device'] as const) {
      const { cloud } = rpcCloud({ data: { ok: false, reason }, error: null });
      expect(await loadLessonQuizzes(cloud, LESSON)).toEqual({ ok: false, reason });
    }
    for (const code of ['42501', '28000']) {
      expect(await loadLessonQuizzes(rpcCloud({ error: { code } }).cloud, LESSON)).toEqual({
        ok: false,
        reason: 'unauthorized',
      });
    }
    for (const data of [null, { ok: true }, { ok: true, items: [{ ...LIST_ITEM, scope: 'x' }] }]) {
      expect(await loadLessonQuizzes(rpcCloud({ data, error: null }).cloud, LESSON)).toEqual({
        ok: false,
        reason: 'failed',
      });
    }
    expect(await loadLessonQuizzes(rpcCloud(new Error('red')).cloud, LESSON)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

const OPEN = {
  ok: true,
  quiz: { id: QUIZ, title: 'Repaso', time_limit_seconds: 120 },
  attempt_id: ATTEMPT,
  seconds_left: 100,
  questions: [
    {
      id: Q1,
      kind: 'single',
      prompt: 'Pregunta',
      options: [{ id: 'a', text: 'Uno' }],
      graded: true,
      // Aunque el servidor mandara la correcta, el cliente no la conserva
      correct: ['a'],
    },
  ],
};

describe('openQuiz', () => {
  it('devuelve las preguntas y el inicio del intento sin la correcta', async () => {
    const { cloud, rpc } = rpcCloud({ data: OPEN, error: null });
    const result = await openQuiz(cloud, QUIZ);
    expect(result).toEqual({
      ok: true,
      quiz: {
        id: QUIZ,
        title: 'Repaso',
        timeLimitSeconds: 120,
        attemptId: ATTEMPT,
        secondsLeft: 100,
        questions: [
          {
            id: Q1,
            kind: 'single',
            prompt: 'Pregunta',
            options: [{ id: 'a', text: 'Uno' }],
            graded: true,
          },
        ],
      },
    });
    expect(JSON.stringify(result)).not.toContain('"correct"');
    expect(rpc).toHaveBeenCalledWith('quiz_for_attempt', { p_quiz: QUIZ });
  });

  it('un cuestionario sin tiempo no trae inicio', async () => {
    const data = { ...OPEN, quiz: { ...OPEN.quiz, time_limit_seconds: null }, attempt_id: null, seconds_left: null };
    const result = await openQuiz(rpcCloud({ data, error: null }).cloud, QUIZ);
    expect(result.ok && result.quiz.attemptId).toBeNull();
  });

  it('entiende las razones y los fallos', async () => {
    for (const reason of ['no_access', 'device'] as const) {
      expect(await openQuiz(rpcCloud({ data: { ok: false, reason }, error: null }).cloud, QUIZ)).toEqual({
        ok: false,
        reason,
      });
    }
    expect(await openQuiz(rpcCloud({ error: { code: '42501' } }).cloud, QUIZ)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(await openQuiz(rpcCloud({ data: { ok: true }, error: null }).cloud, QUIZ)).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await openQuiz(rpcCloud({ error: { code: 'XX000' } }).cloud, QUIZ)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

const GRADED = {
  ok: true,
  attempt_id: ATTEMPT,
  score: 50,
  correct_count: 1,
  graded_count: 2,
  open_count: 1,
  late: false,
  results: [
    { question_id: Q1, status: 'correct', correct: ['a'], explanation: 'Porque sí' },
    { question_id: Q2, status: 'open', correct: null, explanation: '' },
  ],
};

describe('submitQuiz', () => {
  it('manda las respuestas y el inicio, y devuelve la nota con las correctas', async () => {
    const { cloud, rpc } = rpcCloud({ data: GRADED, error: null });
    const result = await submitQuiz(cloud, QUIZ, { [Q1]: 'a', [Q2]: ['x', 'y'] }, ATTEMPT);
    expect(rpc).toHaveBeenCalledWith('submit_quiz_attempt', {
      p_quiz: QUIZ,
      p_answers: { [Q1]: 'a', [Q2]: ['x', 'y'] },
      p_attempt: ATTEMPT,
    });
    expect(result).toEqual({
      ok: true,
      result: {
        attemptId: ATTEMPT,
        score: 50,
        correctCount: 1,
        gradedCount: 2,
        openCount: 1,
        late: false,
        results: [
          { questionId: Q1, status: 'correct', correct: ['a'], explanation: 'Porque sí' },
          { questionId: Q2, status: 'open', correct: null, explanation: '' },
        ],
      },
    });
  });

  it('una nota nula es válida', async () => {
    const data = { ...GRADED, score: null, graded_count: 0, correct_count: 0 };
    const result = await submitQuiz(rpcCloud({ data, error: null }).cloud, QUIZ, {}, null);
    expect(result.ok && result.result.score).toBeNull();
  });

  it('entiende cada razón, la forma inválida y los errores de sesión', async () => {
    for (const reason of [
      'no_access',
      'device',
      'no_start',
      'already_submitted',
      'rate_limited',
    ] as const) {
      expect(
        await submitQuiz(rpcCloud({ data: { ok: false, reason }, error: null }).cloud, QUIZ, {}, null),
      ).toEqual({ ok: false, reason });
    }
    expect(await submitQuiz(rpcCloud({ error: { code: '22023' } }).cloud, QUIZ, {}, null)).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(await submitQuiz(rpcCloud({ error: { code: '28000' } }).cloud, QUIZ, {}, null)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(
      await submitQuiz(rpcCloud({ data: { ok: false, reason: 'otra' }, error: null }).cloud, QUIZ, {}, null),
    ).toEqual({ ok: false, reason: 'failed' });
    expect(await submitQuiz(rpcCloud(new Error('red')).cloud, QUIZ, {}, null)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});
