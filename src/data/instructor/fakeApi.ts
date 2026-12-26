// Una API del panel del instructor con datos inyectados, para las pruebas de las pantallas. Cada función es un vi.fn
// que responde con lo que se le da, o con una respuesta vacía. Nada toca la nube
import { vi } from 'vitest';
import type { InstructorApi } from './api';
import type { InstructorFailure, InstructorResult } from './instructorApi';

export const ok = <T>(value: T): InstructorResult<T> => ({ ok: true, value });
export const fail = (reason: InstructorFailure, hint?: string): InstructorResult<never> =>
  hint ? { ok: false, reason, hint } : { ok: false, reason };

const ID = '00000000-0000-4000-8000-000000000001';

export function fakeApi(overrides: Partial<Record<keyof InstructorApi, unknown>> = {}) {
  const done = () => Promise.resolve(ok(true as const));
  const defaults: Record<keyof InstructorApi, unknown> = {
    listSubjects: vi.fn(() => Promise.resolve(ok([]))),
    getSubject: vi.fn(() => Promise.resolve(fail('not_found', 'not_found'))),
    createSubject: vi.fn(() => Promise.resolve(ok(ID))),
    updateSubject: vi.fn(done),
    createBlock: vi.fn(() => Promise.resolve(ok(ID))),
    updateBlock: vi.fn(done),
    createLesson: vi.fn(() => Promise.resolve(ok(ID))),
    updateLesson: vi.fn(done),
    getLesson: vi.fn(() => Promise.resolve(fail('not_found', 'not_found'))),
    setStatus: vi.fn((_kind: string, _id: string, status: string) => Promise.resolve(ok(status))),
    withdrawFromApproval: vi.fn(() => Promise.resolve(ok('draft' as const))),
    deleteItem: vi.fn(done),
    lessonDeleteCheck: vi.fn(() =>
      Promise.resolve(ok({ mode: 'archive' as const, students: 0, blocked: null })),
    ),
    reorder: vi.fn(done),
    moveLesson: vi.fn(done),
    listQuizzes: vi.fn(() => Promise.resolve(ok([]))),
    getQuiz: vi.fn(() => Promise.resolve(fail('not_found', 'not_found'))),
    createQuiz: vi.fn(() => Promise.resolve(ok(ID))),
    updateQuiz: vi.fn(done),
    setQuizStatus: vi.fn((_id: string, status: string) => Promise.resolve(ok(status))),
    deleteQuiz: vi.fn(done),
    saveQuestion: vi.fn(() => Promise.resolve(ok(ID))),
    deleteQuestion: vi.fn(done),
    reorderQuestions: vi.fn(done),
    listStudents: vi.fn(() => Promise.resolve(ok([]))),
    listAllStudents: vi.fn(() => Promise.resolve(ok({ rows: [], truncated: false }))),
    listStudentDates: vi.fn(() => Promise.resolve(ok({ rows: [], truncated: false }))),
    listSales: vi.fn(() => Promise.resolve(ok([]))),
    salesByMonth: vi.fn(() => Promise.resolve(ok([]))),
    earningsByMonth: vi.fn(() => Promise.resolve(ok([]))),
    royaltyNow: vi.fn(() => Promise.resolve(ok({ pct: null }))),
    myPayouts: vi.fn(() =>
      Promise.resolve(
        ok({
          closedThrough: null,
          owedMxn: 0,
          paidMxn: 0,
          pendingMxn: 0,
          months: [],
          payouts: [],
        }),
      ),
    ),
    listQuizResults: vi.fn(() => Promise.resolve(ok({ minAttempts: 5, quizzes: [] }))),
    getQuizResult: vi.fn(() =>
      Promise.resolve(ok({ minAttempts: 5, attempts: 0, calibrating: true, questions: [] })),
    ),
    getBookingUrl: vi.fn(() => Promise.resolve(ok(''))),
    setBookingUrl: vi.fn((url: string) => Promise.resolve(ok(url))),
    uploadLessonFile: vi.fn(() => Promise.resolve({ ok: true })),
    sweepLessonFiles: vi.fn(() => Promise.resolve({ ok: true })),
    removeLessonFile: vi.fn(() => Promise.resolve({ ok: true })),
    uploadLessonVideo: vi.fn(() => Promise.resolve({ ok: true })),
    lessonVideoStatus: vi.fn(() => Promise.resolve({ ok: true, parts: [], checked: true })),
    lessonVideoLimits: vi.fn(() =>
      Promise.resolve({ maxBytes: 10 * 1024 ** 3, extensions: ['mp4', 'mov'] }),
    ),
  };
  const wrapped: Record<string, unknown> = { ...defaults };
  for (const [key, value] of Object.entries(overrides)) {
    wrapped[key] =
      typeof value === 'function' ? vi.fn(value as (...args: never[]) => unknown) : value;
  }
  return wrapped as unknown as InstructorApi & {
    [K in keyof InstructorApi]: ReturnType<typeof vi.fn>;
  };
}
