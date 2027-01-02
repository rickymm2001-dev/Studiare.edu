// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoadAccess, LoadCatalog } from './loaders';
import { STORE_ACCESS_LIMIT_MS, STORE_LOAD_LIMIT_MS, useStoreData } from './useStoreData';

const catalog = { subjects: [], blocks: [], lessons: [], products: [], prices: [] } as never;
const noAccess: LoadAccess = () => Promise.resolve({ ok: true, access: [] });
const hung = () => new Promise<never>(() => undefined);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useStoreData con la red colgada', () => {
  it('espera hasta el tope y después ofrece intentar de nuevo, que sí carga', async () => {
    const loadCatalog = vi
      .fn<LoadCatalog>()
      .mockImplementationOnce(hung)
      .mockResolvedValue({ ok: true, catalog });
    const { result } = renderHook(() => useStoreData(loadCatalog, noAccess));
    await act(() => vi.advanceTimersByTimeAsync(STORE_LOAD_LIMIT_MS - 1));
    expect(result.current.state.status).toBe('loading');
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(result.current.state.status).toBe('error');
    await act(async () => {
      result.current.retry();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.state.status).toBe('ready');
  });

  it('si lo que se cuelga son los accesos, la vitrina se ve sin ellos', async () => {
    const loadCatalog: LoadCatalog = () => Promise.resolve({ ok: true, catalog });
    const { result } = renderHook(() => useStoreData(loadCatalog, hung));
    await act(() => vi.advanceTimersByTimeAsync(STORE_ACCESS_LIMIT_MS));
    expect(result.current.state).toMatchObject({ status: 'ready', value: { access: [] } });
  });

  it('una carga normal no deja ningún reloj pendiente', async () => {
    const loadCatalog: LoadCatalog = () => Promise.resolve({ ok: true, catalog });
    const { result } = renderHook(() => useStoreData(loadCatalog, noAccess));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.state.status).toBe('ready');
    expect(vi.getTimerCount()).toBe(0);
  });
});
