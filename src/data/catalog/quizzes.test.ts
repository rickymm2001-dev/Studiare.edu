import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  loadLessonQuizzes,
  loadQuizGrades,
  loadQuizOverview,
  openQuiz,
  submitQuiz,
} from './quizzes';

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

const ACCOUNT = '8f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const BLOCK = '9f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const A1 = 'af9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';
const A2 = 'bf9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e5f';

const attemptRow = (id: string, score: number | null, at: string, late = false) => ({
  id,
  submitted_at: at,
  score,
  correct_count: score === null ? 0 : Math.round(score / 10),
  graded_count: score === null ? 0 : 10,
  open_count: 0,
  late,
  // Aunque la base mandara lo contestado, el cliente no lo conserva
  answers: { [Q1]: 'a' },
  results: [{ question_id: Q1, status: 'incorrect' }],
});

interface TableReply {
  data?: unknown;
  error?: unknown;
}

/** Una nube de mentira con rpc, las dos tablas de la lectura de respaldo y la sesión */
function overviewCloud(options: {
  rpc: TableReply | Error;
  quizzes?: TableReply;
  attempts?: TableReply;
  account?: string | null;
}) {
  const rpc = vi.fn((..._args: unknown[]) =>
    options.rpc instanceof Error ? Promise.reject(options.rpc) : Promise.resolve(options.rpc),
  );
  const calls: { table: string; steps: unknown[][] }[] = [];
  const from = vi.fn((table: string) => {
    const call = { table, steps: [] as unknown[][] };
    calls.push(call);
    const reply = table === 'quizzes' ? options.quizzes : options.attempts;
    const result = Promise.resolve(reply ?? { data: null, error: { code: 'XX000' } });
    const chain: Record<string, unknown> = {};
    for (const step of ['select', 'eq', 'order']) {
      chain[step] = (...args: unknown[]) => {
        call.steps.push([step, ...args]);
        return chain;
      };
    }
    for (const last of ['maybeSingle', 'limit']) {
      chain[last] = (...args: unknown[]) => {
        call.steps.push([last, ...args]);
        return result;
      };
    }
    return chain;
  });
  const account = options.account === undefined ? ACCOUNT : options.account;
  const auth = {
    getSession: () =>
      Promise.resolve({ data: { session: account ? { user: { id: account } } : null } }),
  };
  return { cloud: { rpc, from, auth } as unknown as SupabaseClient, rpc, from, calls };
}

const OVERVIEW = {
  ok: true,
  quiz: { id: QUIZ, title: 'Repaso', time_limit_seconds: 120, question_count: 5 },
  course: { id: BLOCK, title: 'Tórax' },
  open: { attempt_id: ATTEMPT, seconds_left: 80 },
  attempt_count: 2,
  best_score: 90,
  attempts: [
    attemptRow(A2, 70, '2027-01-20T10:00:00+00:00'),
    attemptRow(A1, 90, '2027-01-19T10:00:00+00:00'),
  ],
};

describe('loadQuizOverview', () => {
  it('pide la pantalla de inicio con la clase y la devuelve sin respuestas', async () => {
    const { cloud, rpc, from } = overviewCloud({ rpc: { data: OVERVIEW, error: null } });
    const result = await loadQuizOverview(cloud, QUIZ, LESSON);
    expect(result).toEqual({
      ok: true,
      overview: {
        quiz: { id: QUIZ, title: 'Repaso', timeLimitSeconds: 120, questionCount: 5 },
        course: { id: BLOCK, title: 'Tórax' },
        open: { attemptId: ATTEMPT, secondsLeft: 80 },
        attemptCount: 2,
        bestScore: 90,
        attempts: [
          {
            id: A2,
            submittedAt: '2027-01-20T10:00:00+00:00',
            score: 70,
            correctCount: 7,
            gradedCount: 10,
            openCount: 0,
            late: false,
          },
          {
            id: A1,
            submittedAt: '2027-01-19T10:00:00+00:00',
            score: 90,
            correctCount: 9,
            gradedCount: 10,
            openCount: 0,
            late: false,
          },
        ],
        historyLoaded: true,
        accountId: ACCOUNT,
        source: 'server',
      },
    });
    expect(JSON.stringify(result)).not.toMatch(/answers|results|"correct"/);
    expect(rpc).toHaveBeenCalledWith('quiz_overview', { p_quiz: QUIZ, p_lesson: LESSON });
    // Con la función en la base no se leen las tablas
    expect(from).not.toHaveBeenCalled();
  });

  it('sin clase no manda p_lesson, y sin inicio ni curso los deja en null', async () => {
    const data = { ...OVERVIEW, course: null, open: null, attempts: [], attempt_count: 0, best_score: null };
    const { cloud, rpc } = overviewCloud({ rpc: { data, error: null } });
    const result = await loadQuizOverview(cloud, QUIZ);
    expect(rpc).toHaveBeenCalledWith('quiz_overview', { p_quiz: QUIZ });
    expect(result.ok && result.overview.open).toBeNull();
    expect(result.ok && result.overview.course).toBeNull();
    expect(result.ok && result.overview.attempts).toEqual([]);
  });

  it('entiende las razones, los errores de sesión y las respuestas raras', async () => {
    for (const reason of ['no_access', 'device'] as const) {
      const { cloud } = overviewCloud({ rpc: { data: { ok: false, reason }, error: null } });
      expect(await loadQuizOverview(cloud, QUIZ)).toEqual({ ok: false, reason });
    }
    expect(await loadQuizOverview(overviewCloud({ rpc: { error: { code: '42501' } } }).cloud, QUIZ)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    for (const data of [null, { ok: true }, { ...OVERVIEW, attempts: [{ id: 'x' }] }]) {
      expect(await loadQuizOverview(overviewCloud({ rpc: { data, error: null } }).cloud, QUIZ)).toEqual({
        ok: false,
        reason: 'failed',
      });
    }
    expect(await loadQuizOverview(overviewCloud({ rpc: new Error('red') }).cloud, QUIZ)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  describe('con la base sin la migración (PGRST202)', () => {
    const missing = { error: { code: 'PGRST202' } };

    it('lee la vitrina y los intentos propios, solo con fecha, calificación y conteos', async () => {
      const { cloud, calls } = overviewCloud({
        rpc: missing,
        quizzes: {
          data: { id: QUIZ, title: 'Repaso', time_limit_seconds: null, question_count: 4 },
          error: null,
        },
        attempts: {
          data: [
            attemptRow(A2, 40, '2027-01-20T10:00:00+00:00'),
            attemptRow(A1, 80, '2027-01-19T10:00:00+00:00'),
          ],
          error: null,
        },
      });
      const result = await loadQuizOverview(cloud, QUIZ, LESSON);
      expect(result.ok && result.overview).toMatchObject({
        quiz: { id: QUIZ, title: 'Repaso', timeLimitSeconds: null, questionCount: 4 },
        course: null,
        open: null,
        attemptCount: 2,
        bestScore: 80,
        historyLoaded: true,
        accountId: ACCOUNT,
        source: 'direct',
      });
      expect(result.ok && result.overview.attempts.map((attempt) => attempt.score)).toEqual([40, 80]);
      expect(JSON.stringify(result)).not.toMatch(/answers|results|"correct"/);
      const attempts = calls.find((call) => call.table === 'quiz_attempts');
      // Nunca pide lo contestado, y solo la cuenta propia aunque quien pregunta administre el cuestionario
      expect(attempts?.steps).toEqual([
        ['select', 'id, submitted_at, score, correct_count, graded_count, open_count, late'],
        ['eq', 'quiz_id', QUIZ],
        ['eq', 'user_id', ACCOUNT],
        ['order', 'submitted_at', { ascending: false }],
        ['limit', 30],
      ]);
      const quizzes = calls.find((call) => call.table === 'quizzes');
      expect(quizzes?.steps).toEqual([
        ['select', 'id, title, time_limit_seconds, question_count'],
        ['eq', 'id', QUIZ],
        ['maybeSingle'],
      ]);
    });

    it('un cuestionario que la vitrina no muestra y un historial que falla no rompen nada', async () => {
      const { cloud } = overviewCloud({
        rpc: missing,
        quizzes: { data: null, error: null },
        attempts: { data: null, error: { code: '42501' } },
      });
      expect(await loadQuizOverview(cloud, QUIZ)).toEqual({
        ok: true,
        overview: {
          quiz: null,
          course: null,
          open: null,
          attemptCount: 0,
          bestScore: null,
          attempts: [],
          historyLoaded: false,
          accountId: ACCOUNT,
          source: 'direct',
        },
      });
    });

    it('sin sesión no lee nada', async () => {
      const { cloud, from } = overviewCloud({ rpc: missing, account: null });
      expect(await loadQuizOverview(cloud, QUIZ)).toEqual({ ok: false, reason: 'unauthorized' });
      expect(from).not.toHaveBeenCalled();
    });

    it('también reconoce 42883 y un 404', async () => {
      for (const error of [{ code: '42883' }, { status: 404 }]) {
        const { cloud } = overviewCloud({
          rpc: { error },
          quizzes: { data: null, error: null },
          attempts: { data: [], error: null },
        });
        const result = await loadQuizOverview(cloud, QUIZ);
        expect(result.ok && result.overview.source).toBe('direct');
        expect(result.ok && result.overview.historyLoaded).toBe(true);
      }
    });
  });
});

const GRADES = {
  ok: true,
  course: { id: BLOCK, title: 'Tórax', subject_title: 'Anatomía' },
  quizzes: [
    {
      id: QUIZ,
      title: 'Repaso',
      scope: 'lesson',
      lesson_id: LESSON,
      lesson_title: 'Mediastino',
      question_count: 5,
      time_limit_seconds: null,
      can_open: true,
      attempt_count: 2,
      best_score: 90,
      last_score: 70,
      last_at: '2027-01-20T10:00:00+00:00',
      attempts: [attemptRow(A2, 70, '2027-01-20T10:00:00+00:00'), attemptRow(A1, 90, '2027-01-19T10:00:00+00:00')],
    },
    {
      id: Q2,
      title: 'De la materia',
      scope: 'subject',
      lesson_id: null,
      lesson_title: null,
      question_count: 3,
      time_limit_seconds: 600,
      can_open: false,
      attempt_count: 0,
      best_score: null,
      last_score: null,
      last_at: null,
      attempts: [],
    },
  ],
};

describe('loadQuizGrades', () => {
  it('pide el curso y devuelve sus cuestionarios con los intentos, sin respuestas', async () => {
    const { cloud, rpc } = rpcCloud({ data: GRADES, error: null });
    const result = await loadQuizGrades(cloud, BLOCK);
    expect(rpc).toHaveBeenCalledWith('my_quiz_grades', { p_block: BLOCK });
    expect(result.ok && result.grades.course).toEqual({ id: BLOCK, title: 'Tórax', subjectTitle: 'Anatomía' });
    expect(result.ok && result.grades.quizzes[0]).toEqual({
      id: QUIZ,
      title: 'Repaso',
      scope: 'lesson',
      lessonId: LESSON,
      lessonTitle: 'Mediastino',
      questionCount: 5,
      timeLimitSeconds: null,
      canOpen: true,
      attemptCount: 2,
      bestScore: 90,
      lastScore: 70,
      lastAt: '2027-01-20T10:00:00+00:00',
      attempts: [
        {
          id: A2,
          submittedAt: '2027-01-20T10:00:00+00:00',
          score: 70,
          correctCount: 7,
          gradedCount: 10,
          openCount: 0,
          late: false,
        },
        {
          id: A1,
          submittedAt: '2027-01-19T10:00:00+00:00',
          score: 90,
          correctCount: 9,
          gradedCount: 10,
          openCount: 0,
          late: false,
        },
      ],
    });
    expect(result.ok && result.grades.quizzes[1]?.canOpen).toBe(false);
    expect(JSON.stringify(result)).not.toMatch(/answers|results|"correct"/);
  });

  it('sin la migración en la base contesta unavailable', async () => {
    for (const error of [{ code: 'PGRST202' }, { code: '42883' }, { status: 404 }]) {
      expect(await loadQuizGrades(rpcCloud({ error }).cloud, BLOCK)).toEqual({
        ok: false,
        reason: 'unavailable',
      });
    }
  });

  it('entiende las razones, los errores de sesión y las respuestas raras', async () => {
    for (const reason of ['no_access', 'device'] as const) {
      expect(await loadQuizGrades(rpcCloud({ data: { ok: false, reason }, error: null }).cloud, BLOCK)).toEqual({
        ok: false,
        reason,
      });
    }
    expect(await loadQuizGrades(rpcCloud({ error: { code: '28000' } }).cloud, BLOCK)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    for (const data of [null, { ok: true, course: GRADES.course }, { ...GRADES, quizzes: [{ id: QUIZ }] }]) {
      expect(await loadQuizGrades(rpcCloud({ data, error: null }).cloud, BLOCK)).toEqual({
        ok: false,
        reason: 'failed',
      });
    }
    expect(await loadQuizGrades(rpcCloud(new Error('red')).cloud, BLOCK)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});
