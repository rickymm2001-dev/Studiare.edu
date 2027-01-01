import { describe, expect, it } from 'vitest';
import { balance, gapOf } from './balance';

const base = { attend: 555, chart: 335, courses: 368, quizzes: 203, reviews: 345, dates: 318 };

describe('acomodo de Resumen en computadora', () => {
  it('con muchos pendientes las reseñas o los exámenes pasan a la columna ancha', () => {
    const at = balance(base);
    expect([at.reviews, at.dates]).toContain('quizzes');
    expect(gapOf(base, at)).toBeLessThan(40);
  });

  it('con pocos pendientes los dos se quedan a un lado', () => {
    const few = { ...base, attend: 200 };
    expect(balance(few)).toEqual({ reviews: 'side', dates: 'side' });
  });

  it('sin reseñas ni exámenes no hay nada que mover', () => {
    const none = { ...base, reviews: 0, dates: 0 };
    expect(balance(none)).toEqual({ reviews: 'side', dates: 'side' });
  });
});
