// @vitest-environment jsdom
// El modo de Mazos y de Buscar según el curso activo. Mismo criterio que el candado de Repasar
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyAccessResult } from '@/data/catalog/myCourses';
import { accessEntry, NOW } from '../store/testFixtures';
import type { LoadToolsAccess } from './useToolsAccess';
import { useToolsMode } from './useToolsMode';

const now = () => NOW;
const withCourse: MyAccessResult = { ok: true, access: [accessEntry()] };
const withoutCourse: MyAccessResult = { ok: true, access: [] };
const expired: MyAccessResult = {
  ok: true,
  access: [accessEntry({ endsAt: '2027-01-10T00:00:00Z' })],
};

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const mode = (load: LoadToolsAccess, audience: 'pregrado' | 'enarm' = 'pregrado') =>
  renderHook(() => useToolsMode('alumno-1', { load, now, storage: null }, audience));

describe('useToolsMode', () => {
  it('con un curso activo abre', async () => {
    const { result } = mode(() => Promise.resolve(withCourse));
    await waitFor(() => {
      expect(result.current.mode).toBe('open');
    });
  });

  it.each([
    ['sin ningún curso', withoutCourse],
    ['con el curso vencido', expired],
  ])('%s queda en consulta', async (_label, access) => {
    const { result } = mode(() => Promise.resolve(access));
    await waitFor(() => {
      expect(result.current.mode).toBe('locked');
    });
  });

  it('mientras no se sabe, o si no se pudo comprobar, ni abre ni dice que no hay acceso', async () => {
    const pending = mode(() => new Promise(() => undefined));
    expect(pending.result.current).toMatchObject({ mode: 'unknown', failed: false });
    const load = vi
      .fn<LoadToolsAccess>()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValueOnce(withCourse);
    const failed = mode(load);
    await waitFor(() => {
      expect(failed.result.current).toMatchObject({ mode: 'unknown', failed: true });
    });
    // Reintentar vuelve a preguntar
    act(() => {
      failed.result.current.retry();
    });
    await waitFor(() => {
      expect(failed.result.current).toMatchObject({ mode: 'open', failed: false });
    });
  });

  it('sin servidor configurado abre', async () => {
    const { result } = mode(() => Promise.resolve(null));
    await waitFor(() => {
      expect(result.current.mode).toBe('open');
    });
  });

  it('en el ENARM siempre abre y no pregunta por cursos', () => {
    const load = vi.fn<LoadToolsAccess>().mockResolvedValue(withoutCourse);
    const { result } = mode(load, 'enarm');
    expect(result.current.mode).toBe('open');
    expect(load).not.toHaveBeenCalled();
  });
});
