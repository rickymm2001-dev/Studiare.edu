import { describe, expect, it } from 'vitest';
import { balance, gapOf, settle, type Heights, type Placement } from './balance';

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

  it('una tarjeta ya puesta no se mueve por unos pixeles, aunque su alto cambie al cambiar de columna', () => {
    // Las reseñas miden 30 más en la columna angosta, y cada medida diría que van en la otra
    const tall = (at: Placement): Heights => ({
      attend: 400,
      chart: 300,
      courses: 200,
      quizzes: 200,
      reviews: at.reviews === 'side' ? 110 : 140,
      dates: 0,
    });
    let at: Placement = { reviews: 'side', dates: 'side' };
    const seen: Placement[] = [];
    for (let turn = 0; turn < 6; turn += 1) {
      at = settle(tall(at), at);
      seen.push(at);
    }
    expect(new Set(seen.slice(1)).size).toBe(1);
  });

  it('si la diferencia sí se nota la tarjeta se mueve', () => {
    const at = settle(base, { reviews: 'side', dates: 'side' });
    expect(at).toEqual(balance(base));
  });

  it('sin reseñas ni exámenes no hay nada que mover', () => {
    const none = { ...base, reviews: 0, dates: 0 };
    expect(balance(none)).toEqual({ reviews: 'side', dates: 'side' });
  });
});
