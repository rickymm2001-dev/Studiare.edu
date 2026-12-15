// @vitest-environment jsdom
// Cómo va cada panel. Cada lectura llega por su lado, la que falla se queda callada, y contar de nuevo las repite todas
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePanelStatus } from './panelStatus';

describe('usePanelStatus', () => {
  it('cada lectura llega sin esperar a las demás, y la que falla no dice nada', async () => {
    const readers = {
      rapida: () => Promise.resolve({ status: 'Todo bien' }),
      lenta: () => new Promise<never>(() => undefined),
      caida: () => Promise.reject(new Error('sin red')),
    };
    const { result } = renderHook(() => usePanelStatus(readers));
    expect(result.current.lines).toEqual({});
    await waitFor(() => {
      expect(result.current.lines).toEqual({ rapida: { status: 'Todo bien' }, caida: null });
    });
  });

  it('contar de nuevo vuelve a leer, sin borrar lo que ya se sabía', async () => {
    let n = 0;
    const read = vi.fn(() => {
      n += 1;
      return Promise.resolve({ status: `Lectura ${String(n)}` });
    });
    const readers = { uno: read };
    const { result } = renderHook(() => usePanelStatus(readers));
    await waitFor(() => {
      expect(result.current.lines.uno).toEqual({ status: 'Lectura 1' });
    });
    act(() => {
      result.current.recount();
    });
    expect(result.current.lines.uno).toEqual({ status: 'Lectura 1' });
    await waitFor(() => {
      expect(result.current.lines.uno).toEqual({ status: 'Lectura 2' });
    });
    expect(read).toHaveBeenCalledTimes(2);
  });
});
