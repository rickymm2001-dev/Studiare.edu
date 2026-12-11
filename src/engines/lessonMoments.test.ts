import { describe, expect, it } from 'vitest';
import {
  compareMoments,
  formatLessonClock,
  formatMoment,
  lessonPath,
  normalizeMoment,
  parseLessonMoment,
  pruneMoments,
  sortedMoments,
  withMoment,
} from './lessonMoments';

const tree = [
  { id: 'a', children: [{ id: 'b', children: [] }] },
  { id: 'c', children: [] },
];

describe('lessonMoments', () => {
  it('poda los minutos de líneas que ya no existen', () => {
    const moments = {
      a: { part: 1, seconds: 5 },
      b: { part: 1, seconds: 9 },
      gone: { part: 1, seconds: 1 },
    };
    expect(pruneMoments(moments, tree)).toEqual({ a: moments.a, b: moments.b });
  });

  it('devuelve el mismo objeto si no hay nada que podar y undefined si no queda ninguno', () => {
    const moments = { a: { part: 1, seconds: 5 } };
    expect(pruneMoments(moments, tree)).toBe(moments);
    expect(pruneMoments({ gone: { part: 1, seconds: 1 } }, tree)).toBeUndefined();
    expect(pruneMoments(undefined, tree)).toBeUndefined();
  });

  it('pone y quita el minuto de una línea sin mutar', () => {
    const base = { a: { part: 1, seconds: 5 } };
    const next = withMoment(base, 'b', { part: 1, seconds: 7.9 });
    expect(next).toEqual({ a: base.a, b: { part: 1, seconds: 7 } });
    expect(base).toEqual({ a: { part: 1, seconds: 5 } });
    expect(withMoment(next, 'a', null)).toEqual({ b: { part: 1, seconds: 7 } });
    expect(withMoment(base, 'a', null)).toBeUndefined();
    expect(withMoment(undefined, 'a', null)).toBeUndefined();
    expect(withMoment(base, 'a', { part: 1, seconds: 6 })).toEqual({ a: { part: 1, seconds: 6 } });
  });

  it('normaliza valores raros', () => {
    expect(normalizeMoment({ part: -2, seconds: Number.NaN })).toEqual({ part: 1, seconds: 0 });
    expect(normalizeMoment({ part: 1.9, seconds: -4 })).toEqual({ part: 1, seconds: 0 });
    expect(normalizeMoment({ part: Number.POSITIVE_INFINITY, seconds: 3.2 })).toEqual({
      part: 1,
      seconds: 3,
    });
  });

  it('ordena por parte y segundo, y empata por ID', () => {
    const list = sortedMoments({
      z: { part: 2, seconds: 0 },
      y: { part: 1, seconds: 90 },
      x: { part: 1, seconds: 90 },
      w: { part: 1, seconds: 10 },
    });
    expect(list.map((item) => item.nodeId)).toEqual(['w', 'x', 'y', 'z']);
    expect(sortedMoments(undefined)).toEqual([]);
    expect(compareMoments({ part: 1, seconds: 5 }, { part: 1, seconds: 3 })).toBeGreaterThan(0);
  });

  it('da formato de reloj', () => {
    expect(formatLessonClock(0)).toBe('0:00');
    expect(formatLessonClock(307)).toBe('5:07');
    expect(formatLessonClock(3907)).toBe('1:05:07');
    expect(formatLessonClock(-5)).toBe('0:00');
    expect(formatMoment({ part: 1, seconds: 307 })).toBe('5:07');
    expect(formatMoment({ part: 2, seconds: 307 }, 3)).toBe('Parte 2 · 5:07');
  });

  it('arma la dirección', () => {
    expect(lessonPath('abc')).toBe('/clase/abc');
    expect(lessonPath('abc', null)).toBe('/clase/abc');
    expect(lessonPath('abc', { part: 1, seconds: 75 })).toBe('/clase/abc?t=75');
    expect(lessonPath('abc', { part: 2, seconds: 75.6 })).toBe('/clase/abc?t=75&parte=2');
  });

  it('lee la dirección de forma tolerante y hace ida y vuelta', () => {
    const moment = { part: 2, seconds: 75 };
    const url = new URL(`http://x${lessonPath('abc', moment)}`);
    expect(parseLessonMoment(url.searchParams)).toEqual(moment);
    expect(parseLessonMoment(new URLSearchParams('t=10'))).toEqual({ part: 1, seconds: 10 });
    expect(parseLessonMoment(new URLSearchParams('t= 90.7 &parte=x'))).toEqual({
      part: 1,
      seconds: 90,
    });
    expect(parseLessonMoment(new URLSearchParams('parte=2'))).toBeNull();
    expect(parseLessonMoment(new URLSearchParams('t=-5'))).toBeNull();
    expect(parseLessonMoment(new URLSearchParams('t=abc'))).toBeNull();
    expect(parseLessonMoment(new URLSearchParams('t=99999999999999999999'))).toBeNull();
    expect(parseLessonMoment({ get: () => null })).toBeNull();
  });
});
