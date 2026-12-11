import { describe, expect, it } from 'vitest';
import {
  countOptions,
  deadlineFrom,
  formatExamClock,
  isLowTime,
  lessonBreakdown,
  navigationSummary,
  nextUnanswered,
  percentOf,
  secondsUntil,
  totalSeconds,
} from './partialExam';

describe('reloj del simulador', () => {
  it('cuenta los segundos que faltan hacia arriba y nunca en negativo', () => {
    expect(secondsUntil(10_000, 0)).toBe(10);
    expect(secondsUntil(10_000, 9_001)).toBe(1);
    expect(secondsUntil(10_000, 10_000)).toBe(0);
    expect(secondsUntil(10_000, 15_000)).toBe(0);
  });

  it('arma el límite con lo que dijo el servidor y la hora de llegada', () => {
    expect(deadlineFrom(90, 1_000)).toBe(91_000);
    expect(deadlineFrom(-5, 1_000)).toBe(1_000);
  });

  it('escribe el reloj con minutos y segundos, y con horas desde una hora', () => {
    expect(formatExamClock(0)).toBe('0:00');
    expect(formatExamClock(75)).toBe('1:15');
    expect(formatExamClock(3000)).toBe('50:00');
    expect(formatExamClock(3725)).toBe('1:02:05');
    expect(formatExamClock(-3)).toBe('0:00');
  });

  it('avisa en el último minuto o en la última décima parte', () => {
    expect(isLowTime(60, 600)).toBe(true);
    expect(isLowTime(61, 600)).toBe(false);
    expect(isLowTime(300, 3000)).toBe(true);
    expect(isLowTime(301, 3000)).toBe(false);
  });

  it('el tiempo total es fijo por pregunta', () => {
    expect(totalSeconds(20, 75)).toBe(1500);
    expect(totalSeconds(-1, 75)).toBe(0);
  });
});

describe('cuántas preguntas', () => {
  it('ofrece los pasos que caben y al final todas, con el tope', () => {
    expect(countOptions(55, 60)).toEqual([
      { count: 10, all: false },
      { count: 20, all: false },
      { count: 40, all: false },
      { count: 55, all: true },
    ]);
    expect(countOptions(500, 60)).toEqual([
      { count: 10, all: false },
      { count: 20, all: false },
      { count: 40, all: false },
      { count: 60, all: true },
    ]);
  });

  it('con pocas preguntas solo queda todas, y sin preguntas no hay opciones', () => {
    expect(countOptions(6, 60)).toEqual([{ count: 6, all: true }]);
    expect(countOptions(20, 60)).toEqual([
      { count: 10, all: false },
      { count: 20, all: true },
    ]);
    expect(countOptions(0, 60)).toEqual([]);
  });
});

describe('navegación', () => {
  const ids = ['a', 'b', 'c', 'd'];

  it('cuenta contestadas, marcadas y sin contestar', () => {
    expect(navigationSummary(ids, new Set(['a', 'c']), new Set(['c', 'd']))).toEqual({
      total: 4,
      answered: 2,
      flagged: 2,
      unanswered: 2,
    });
  });

  it('busca la siguiente sin contestar dando la vuelta', () => {
    expect(nextUnanswered(ids, new Set(['a', 'b']), 0)).toBe(2);
    expect(nextUnanswered(ids, new Set(['b', 'c', 'd']), 1)).toBe(0);
    expect(nextUnanswered(ids, new Set(ids), 2)).toBeNull();
  });
});

describe('aciertos del intento', () => {
  it('saca el porcentaje entero de lo calificado', () => {
    expect(percentOf(2, 3)).toBe(67);
    expect(percentOf(0, 4)).toBe(0);
    expect(percentOf(5, 5)).toBe(100);
    expect(percentOf(0, 0)).toBeNull();
  });

  it('ordena el desglose por la posición de la clase y le pone su porcentaje', () => {
    expect(
      lessonBreakdown([
        { lessonId: 'l2', title: 'Túbulo', position: 2, correct: 1, graded: 2 },
        { lessonId: 'l1', title: 'Glomérulo', position: 1, correct: 3, graded: 3 },
      ]),
    ).toEqual([
      { lessonId: 'l1', title: 'Glomérulo', position: 1, correct: 3, graded: 3, percent: 100 },
      { lessonId: 'l2', title: 'Túbulo', position: 2, correct: 1, graded: 2, percent: 50 },
    ]);
  });
});
