// El orden de las preguntas en los resultados, su respuesta correcta con palabras y el orden de una lista que cambia de lugar. Datos
// de relleno
import { describe, expect, it } from 'vitest';
import type { QuestionResult } from '@/data/instructor/instructorApi';
import { moved, movedTo } from './instructorState';
import { correctAnswerText, mostMissedFirst } from './quizResults';

const question = (position: number, correctPct: number | null, open = false): QuestionResult => ({
  id: `00000000-0000-4000-8000-00000000000${String(position)}`,
  position,
  kind: open ? 'fill_blank' : 'single',
  prompt: `Pregunta ${String(position)}`,
  open,
  graded: correctPct === null ? 0 : 10,
  correct: correctPct === null ? 0 : Math.round(correctPct / 10),
  unanswered: 0,
  correctPct,
});

describe('mostMissedFirst', () => {
  it('pone primero la de menor acierto, después las que calibran y al final las abiertas', () => {
    const sorted = mostMissedFirst([
      question(1, 90),
      question(2, null, true),
      question(3, 20),
      question(4, null),
      question(5, 60),
    ]);
    expect(sorted.map((q) => q.position)).toEqual([3, 5, 1, 4, 2]);
  });

  it('los empates quedan en el orden del cuestionario y no cambia la lista original', () => {
    const list = [question(3, 50), question(1, 50), question(2, 50)];
    expect(mostMissedFirst(list).map((q) => q.position)).toEqual([1, 2, 3]);
    expect(list.map((q) => q.position)).toEqual([3, 1, 2]);
  });

  it('cero por ciento va antes que todo', () => {
    expect(mostMissedFirst([question(1, 10), question(2, 0)]).map((q) => q.position)).toEqual([
      2, 1,
    ]);
  });
});

describe('correctAnswerText', () => {
  const options = [
    { id: 'o1', text: 'Uno' },
    { id: 'o2', text: 'Dos' },
    { id: 'o3', text: 'Tres' },
  ];

  it('dice el texto de las opciones correctas, en el orden en que se ven', () => {
    expect(correctAnswerText({ kind: 'single', options, correct: ['o2'] })).toBe('Dos');
    expect(correctAnswerText({ kind: 'multiple', options, correct: ['o3', 'o1'] })).toBe(
      'Uno · Tres',
    );
  });

  it('dice verdadero o falso, y todas las que acepta una de completar', () => {
    expect(correctAnswerText({ kind: 'true_false', options: [], correct: ['true'] })).toBe(
      'Verdadero',
    );
    expect(correctAnswerText({ kind: 'true_false', options: [], correct: ['false'] })).toBe(
      'Falso',
    );
    expect(
      correctAnswerText({ kind: 'fill_blank', options: [], correct: ['aorta', 'la aorta'] }),
    ).toBe('aorta · la aorta');
  });

  it('una abierta, o una opción que ya no existe, no tiene', () => {
    expect(correctAnswerText({ kind: 'fill_blank', options: [], correct: null })).toBeNull();
    expect(correctAnswerText({ kind: 'single', options, correct: ['o9'] })).toBeNull();
  });
});

describe('movedTo', () => {
  const ids = ['a', 'b', 'c', 'd'];

  it('lleva un elemento a cualquier posición de un solo paso', () => {
    expect(movedTo(ids, 0, 3)).toEqual(['b', 'c', 'd', 'a']);
    expect(movedTo(ids, 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(movedTo(ids, 1, 2)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('un paso da lo mismo que las flechas', () => {
    expect(movedTo(ids, 1, 2)).toEqual(moved(ids, 1, 1));
    expect(movedTo(ids, 2, 1)).toEqual(moved(ids, 2, -1));
  });

  it('no cambia nada si la posición es la misma o no existe', () => {
    expect(movedTo(ids, 2, 2)).toBeNull();
    expect(movedTo(ids, 0, 4)).toBeNull();
    expect(movedTo(ids, -1, 2)).toBeNull();
    expect(movedTo(ids, 1, 1.5)).toBeNull();
    expect(ids).toEqual(['a', 'b', 'c', 'd']);
  });
});
