import { describe, expect, it } from 'vitest';
import {
  isLessonDone,
  LESSON_DONE_PERCENT,
  lessonProgressPercent,
  resolveWatchedPercent,
} from './lessonCompletion';

describe('lessonCompletion', () => {
  it('el umbral es uno solo, 90 por ciento', () => {
    expect(LESSON_DONE_PERCENT).toBe(90);
  });

  it('una clase está terminada al llegar al umbral, con el porcentaje redondeado como se muestra', () => {
    expect(isLessonDone({ watchedPercent: 90 })).toBe(true);
    expect(isLessonDone({ watchedPercent: 100 })).toBe(true);
    expect(isLessonDone({ watchedPercent: 89.5 })).toBe(true);
    expect(isLessonDone({ watchedPercent: 89.4 })).toBe(false);
    expect(isLessonDone({ watchedPercent: 0 })).toBe(false);
  });

  it('sin dato de avance no está terminada', () => {
    expect(isLessonDone({ watchedPercent: null })).toBe(false);
    expect(isLessonDone({ watchedPercent: Number.NaN })).toBe(false);
    expect(isLessonDone({ watchedPercent: null, seenMarked: false })).toBe(false);
  });

  it('marcada a mano está terminada aunque no se haya visto nada', () => {
    expect(isLessonDone({ watchedPercent: null, seenMarked: true })).toBe(true);
    expect(isLessonDone({ watchedPercent: 3, seenMarked: true })).toBe(true);
  });

  it('en el avance del curso cuenta lo visto, y la marcada cuenta completa', () => {
    expect(lessonProgressPercent({ watchedPercent: 40 })).toBe(40);
    expect(lessonProgressPercent({ watchedPercent: null })).toBe(0);
    expect(lessonProgressPercent({ watchedPercent: Number.NaN })).toBe(0);
    expect(lessonProgressPercent({ watchedPercent: 140 })).toBe(100);
    expect(lessonProgressPercent({ watchedPercent: -5 })).toBe(0);
    expect(lessonProgressPercent({ watchedPercent: 10, seenMarked: true })).toBe(100);
    expect(lessonProgressPercent({ watchedPercent: null, seenMarked: true })).toBe(100);
  });

  it('con dato del servidor y de este dispositivo se muestra el mayor, para que el avance no retroceda', () => {
    expect(resolveWatchedPercent(35, 80)).toBe(80);
    expect(resolveWatchedPercent(95, 40)).toBe(95);
    expect(resolveWatchedPercent(50, 50)).toBe(50);
    expect(resolveWatchedPercent(35, null)).toBe(35);
    expect(resolveWatchedPercent(35, undefined)).toBe(35);
    expect(resolveWatchedPercent(35, Number.NaN)).toBe(35);
  });

  it('lo local es el respaldo cuando el servidor no sabe o todavía va en cero', () => {
    expect(resolveWatchedPercent(null, 60)).toBe(60);
    expect(resolveWatchedPercent(undefined, 60)).toBe(60);
    expect(resolveWatchedPercent(0, 60)).toBe(60);
    expect(resolveWatchedPercent(Number.NaN, 60)).toBe(60);
  });

  it('sin nada local queda lo del servidor, cero o desconocido', () => {
    expect(resolveWatchedPercent(0, null)).toBe(0);
    expect(resolveWatchedPercent(0, undefined)).toBe(0);
    expect(resolveWatchedPercent(null, null)).toBeNull();
    expect(resolveWatchedPercent(undefined, undefined)).toBeNull();
    expect(resolveWatchedPercent(null, Number.NaN)).toBeNull();
  });
});
