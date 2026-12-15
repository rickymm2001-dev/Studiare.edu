import { describe, expect, it } from 'vitest';
import { axisTicks, labelEvery, niceStep } from './axisTicks';

describe('axisTicks', () => {
  it('da pasos redondos y el tope alcanza para el máximo', () => {
    expect(axisTicks(133_000, 7)).toEqual([0, 20, 40, 60, 80, 100, 120, 140].map((n) => n * 1000));
    for (const max of [1, 7, 99, 1234, 98_765, 2_500_000]) {
      expect(axisTicks(max, 7).at(-1)).toBeGreaterThanOrEqual(max);
    }
  });

  it('los alumnos van de uno en uno, sin medias marcas', () => {
    expect(axisTicks(3, 7, true)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(axisTicks(17, 7, true).every(Number.isInteger)).toBe(true);
  });

  it('sin nada que medir el eje va de uno en uno y no se divide entre cero', () => {
    expect(niceStep(0, 7)).toBe(1);
    expect(axisTicks(0, 2)).toEqual([0, 1, 2]);
  });

  it('salta etiquetas solo cuando no caben', () => {
    expect(labelEvery(9, 440, 22)).toBe(1);
    expect(labelEvery(30, 330, 22)).toBe(2);
    expect(labelEvery(0, 330, 22)).toBe(1);
  });
});
