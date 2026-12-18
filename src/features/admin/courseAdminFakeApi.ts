// Una API del panel de cursos con datos inyectados, para las pruebas de las pantallas. Cada función es un
// vi.fn que responde con lo que se le da, o con una lista vacía. Nada toca la nube
import { vi } from 'vitest';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';

export const ok = <T>(value: T): CourseAdminResult<T> => ({ ok: true, value });
export const fail = (
  reason: 'not_admin' | 'no_session' | 'network' | 'invalid' | 'unknown',
  message?: string,
): CourseAdminResult<never> => (message ? { ok: false, reason, message } : { ok: false, reason });

export function fakeApi(overrides: Partial<Record<keyof CourseAdminApi, unknown>> = {}) {
  const defaults: Record<keyof CourseAdminApi, unknown> = {
    findStudent: vi.fn(() => Promise.resolve(ok([]))),
    listUserAccess: vi.fn(() => Promise.resolve(ok([]))),
    giveAccess: vi.fn(() => Promise.resolve(ok('00000000-0000-4000-8000-000000000001'))),
    notifyAccess: vi.fn(() => Promise.resolve(ok({ sent: true as const }))),
    revokeAccess: vi.fn(() => Promise.resolve(ok(true))),
    listOrders: vi.fn(() => Promise.resolve(ok({ rows: [], total: 0 }))),
    listIncidents: vi.fn(() => Promise.resolve(ok({ rows: [], total: 0 }))),
    listProducts: vi.fn(() => Promise.resolve(ok([]))),
    listPriceHistory: vi.fn(() => Promise.resolve(ok([]))),
    createProduct: vi.fn(() => Promise.resolve(ok('00000000-0000-4000-8000-000000000002'))),
    updateProduct: vi.fn(() => Promise.resolve(ok(true as const))),
    setProductPrice: vi.fn(() => Promise.resolve(ok('00000000-0000-4000-8000-000000000003'))),
    listInstructors: vi.fn(() => Promise.resolve(ok([]))),
    listSubjects: vi.fn(() => Promise.resolve(ok([]))),
    setInstructorRole: vi.fn(() => Promise.resolve(ok(true as const))),
    assignSubjectInstructor: vi.fn(() => Promise.resolve(ok(true as const))),
    listAlerts: vi.fn(() => Promise.resolve(ok({ rows: [], total: 0 }))),
    attendAlert: vi.fn(() => Promise.resolve(ok(true))),
    listReviews: vi.fn(() => Promise.resolve(ok({ rows: [], total: 0 }))),
    setReviewHidden: vi.fn(() => Promise.resolve(ok(true))),
    listBlocks: vi.fn(() => Promise.resolve(ok([]))),
    listLessons: vi.fn(() => Promise.resolve(ok([]))),
  };
  const wrapped: Record<string, unknown> = { ...defaults };
  for (const [key, value] of Object.entries(overrides)) {
    wrapped[key] =
      typeof value === 'function' ? vi.fn(value as (...args: never[]) => unknown) : value;
  }
  return wrapped as unknown as CourseAdminApi & {
    [K in keyof CourseAdminApi]: ReturnType<typeof vi.fn>;
  };
}
