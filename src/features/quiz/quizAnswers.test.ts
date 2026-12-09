import { describe, expect, it } from 'vitest';
import type { QuizQuestion } from '@/data/catalog/quizzes';
import { buildAnswers, countAnswered, formatClock, isAnswered, toggleOption } from './quizAnswers';

const question = (id: string, kind: QuizQuestion['kind']): QuizQuestion => ({
  id,
  kind,
  prompt: id,
  options: [
    { id: 'a', text: 'A' },
    { id: 'b', text: 'B' },
    { id: 'c', text: 'C' },
  ],
  graded: true,
});
const single = question('s', 'single');
const multiple = question('m', 'multiple');
const fill = question('f', 'fill_blank');

describe('respuestas del cuestionario', () => {
  it('lo vacío no cuenta como contestado ni se manda', () => {
    const draft = { s: 'a', m: [], f: '   ' };
    expect(isAnswered(single, draft)).toBe(true);
    expect(isAnswered(multiple, draft)).toBe(false);
    expect(isAnswered(fill, draft)).toBe(false);
    expect(countAnswered([single, multiple, fill], draft)).toBe(1);
    expect(buildAnswers([single, multiple, fill], draft)).toEqual({ s: 'a' });
  });

  it('el texto de completar se manda como se escribió', () => {
    expect(buildAnswers([fill], { f: ' Núcleo ' })).toEqual({ f: ' Núcleo ' });
  });

  it('marcar y desmarcar conserva el orden de las opciones', () => {
    const first = toggleOption(multiple, undefined, 'c');
    expect(first).toEqual(['c']);
    const second = toggleOption(multiple, first, 'a');
    expect(second).toEqual(['a', 'c']);
    expect(toggleOption(multiple, second, 'c')).toEqual(['a']);
  });

  it('formatea el reloj', () => {
    expect(formatClock(307)).toBe('5:07');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-4)).toBe('0:00');
  });
});
