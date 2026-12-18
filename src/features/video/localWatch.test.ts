// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  localWatchedPercent,
  readLocalWatch,
  recordLocalWatch,
  useLocalWatched,
} from './localWatch';

describe('lo visto en este dispositivo', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('guarda dónde ibas y lo más lejos que llegaste, que nunca baja', () => {
    recordLocalWatch('U1', 'L1', 1, 300, 600, 1);
    recordLocalWatch('U1', 'L1', 1, 100, 600, 2);
    expect(readLocalWatch('U1', 'L1', 1)).toEqual({
      position: 100,
      furthest: 300,
      duration: 600,
      at: 2,
    });
    expect(localWatchedPercent('U1', 'L1')).toBe(50);
  });

  it('suma las partes y separa a cada alumno', () => {
    recordLocalWatch('U1', 'L1', 1, 600, 600);
    recordLocalWatch('U1', 'L1', 2, 0, 600);
    expect(localWatchedPercent('U1', 'L1')).toBe(50);
    expect(localWatchedPercent('U2', 'L1')).toBeNull();
    expect(localWatchedPercent('U1', 'L2')).toBeNull();
  });

  it('sin alumno o con datos rotos no guarda nada', () => {
    recordLocalWatch('', 'L1', 1, 10, 600);
    recordLocalWatch('U1', 'L1', 1, Number.NaN, 600);
    expect(readLocalWatch('U1', 'L1', 1)).toBeNull();
    localStorage.setItem('studiare.clase.vista.v1', '{roto');
    expect(localWatchedPercent('U1', 'L1')).toBeNull();
  });
});

describe('lo visto de varias clases, para las pantallas', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(cleanup);

  it('ya trae lo guardado en el primer pintado, y también cuando la lista de clases llega después', () => {
    recordLocalWatch('U1', 'L1', 1, 300, 600);
    recordLocalWatch('U1', 'L2', 1, 600, 600);
    const { result, rerender } = renderHook(
      ({ ids }: { ids: string[] }) => useLocalWatched('U1', ids),
      { initialProps: { ids: [] as string[] } },
    );
    expect(result.current.size).toBe(0);
    rerender({ ids: ['L1', 'L2', 'L3'] });
    expect([...result.current]).toEqual([
      ['L1', 50],
      ['L2', 100],
    ]);
  });

  it('se actualiza cuando el reproductor guarda, y conserva el mismo mapa si nada cambió', () => {
    const ids = ['L1'];
    const { result, rerender } = renderHook(() => useLocalWatched('U1', ids));
    const empty = result.current;
    expect(empty.size).toBe(0);
    rerender();
    expect(result.current).toBe(empty);
    act(() => {
      recordLocalWatch('U1', 'L1', 1, 450, 600);
    });
    expect(result.current.get('L1')).toBe(75);
  });

  it('sin alumno no hay nada', () => {
    recordLocalWatch('U1', 'L1', 1, 300, 600);
    const { result } = renderHook(() => useLocalWatched('', ['L1']));
    expect(result.current.size).toBe(0);
  });
});
