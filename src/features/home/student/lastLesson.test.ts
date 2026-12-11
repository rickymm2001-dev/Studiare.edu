// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAST_LESSON_KEY_PREFIX, readLastLesson, writeLastLesson } from './lastLesson';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const AT = new Date('2027-01-15T12:00:00Z');

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('última clase abierta', () => {
  it('guarda y lee el id y la fecha, y nada más', () => {
    writeLastLesson('u1', ID, AT);
    expect(readLastLesson('u1')).toEqual({ lessonId: ID, openedAt: AT.toISOString() });
    expect(JSON.parse(localStorage.getItem(`${LAST_LESSON_KEY_PREFIX}u1`) ?? '{}')).toEqual({
      lessonId: ID,
      openedAt: AT.toISOString(),
    });
  });

  it('es por usuario', () => {
    writeLastLesson('u1', ID, AT);
    expect(readLastLesson('u2')).toBeNull();
  });

  it('la última que se abre reemplaza a la anterior', () => {
    writeLastLesson('u1', ID, AT);
    writeLastLesson('u1', 'otra', new Date('2027-01-16T12:00:00Z'));
    expect(readLastLesson('u1')?.lessonId).toBe('otra');
  });

  it('un dato roto o con otra forma se ignora', () => {
    localStorage.setItem(`${LAST_LESSON_KEY_PREFIX}u1`, '{no es json');
    expect(readLastLesson('u1')).toBeNull();
    localStorage.setItem(`${LAST_LESSON_KEY_PREFIX}u1`, JSON.stringify({ lessonId: 5 }));
    expect(readLastLesson('u1')).toBeNull();
    localStorage.setItem(
      `${LAST_LESSON_KEY_PREFIX}u1`,
      JSON.stringify({ lessonId: ID, openedAt: 'ayer' }),
    );
    expect(readLastLesson('u1')).toBeNull();
  });

  it('sin usuario no lee ni escribe', () => {
    writeLastLesson('', ID, AT);
    expect(localStorage.length).toBe(0);
    expect(readLastLesson('')).toBeNull();
  });

  it('tolera un almacenamiento que falla', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('lleno');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(() => {
      writeLastLesson('u1', ID, AT);
    }).not.toThrow();
    expect(readLastLesson('u1')).toBeNull();
  });
});
