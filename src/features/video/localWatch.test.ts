// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { localWatchedPercent, readLocalWatch, recordLocalWatch } from './localWatch';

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
