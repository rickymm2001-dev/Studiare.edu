// Las herramientas de la apertura con datos inyectados, para las pruebas de las pantallas. Cada función es un vi.fn que
// responde con lo que se le da. Sin nada, el servidor está al día y no hay cuentas pendientes. Nada toca la nube
import { vi } from 'vitest';
import type { OpeningResult, OpeningToolsApi } from '@/data/admin/openingTools';

export const done = <T>(value: T): OpeningResult<T> => ({ ok: true, value });
export const UNAVAILABLE: OpeningResult<never> = { ok: false, reason: 'unavailable' };

export function fakeOpeningApi(overrides: Partial<OpeningToolsApi> = {}) {
  const api: OpeningToolsApi = {
    withoutPassword: () => Promise.resolve(done({ rows: [], total: 0 })),
    signIn: () => Promise.resolve(done({ hasPassword: true, lastSignInAt: null })),
    giveBatch: () => Promise.resolve(done([])),
    readNotice: () =>
      Promise.resolve(done({ enabled: false, text: '', tone: 'notice' as const, updatedAt: null })),
    saveNotice: (input) => Promise.resolve(done({ ...input })),
    ...overrides,
  };
  return {
    withoutPassword: vi.fn(api.withoutPassword),
    signIn: vi.fn(api.signIn),
    giveBatch: vi.fn(api.giveBatch),
    readNotice: vi.fn(api.readNotice),
    saveNotice: vi.fn(api.saveNotice),
  };
}
