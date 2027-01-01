// @vitest-environment jsdom
// El capítulo del Calendario depende de lo que el servidor sabe guardar
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTourDates } from './tourDates';

const mocks = vi.hoisted(() => ({
  enabled: true,
  cached: null as boolean | null,
  load: vi.fn(),
}));

vi.mock('@/config/featureFlags', () => ({ isFeatureEnabled: () => mocks.enabled }));
vi.mock('@/data/cloud/client', () => ({ loadCloud: () => Promise.resolve({}) }));
vi.mock('@/data/catalog/studentDates', () => ({
  readCachedDates: () => ({ dates: [], details: mocks.cached }),
  loadCalendarDates: mocks.load,
}));

beforeEach(() => {
  mocks.enabled = true;
  mocks.cached = null;
  mocks.load.mockReset();
});
afterEach(cleanup);

describe('useTourDates', () => {
  it('con la bandera apagada no pregunta nada', () => {
    mocks.enabled = false;
    const { result } = renderHook(() => useTourDates('u'));
    expect(result.current).toBe('off');
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it.each([
    [true, 'rich'],
    [false, 'basic'],
  ])('con title y color %s queda en %s', async (details, dates) => {
    mocks.load.mockResolvedValue({ ok: true, dates: [], details });
    const { result } = renderHook(() => useTourDates('u'));
    await waitFor(() => {
      expect(result.current).toBe(dates);
    });
  });

  it('sin las funciones en el servidor no enseña a guardar, aunque antes se pudiera', async () => {
    mocks.cached = true;
    mocks.load.mockResolvedValue({ ok: false, reason: 'unavailable' });
    const { result } = renderHook(() => useTourDates('u'));
    expect(result.current).toBe('rich');
    await waitFor(() => {
      expect(result.current).toBe('off');
    });
  });
});
