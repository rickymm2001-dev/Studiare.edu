// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readIncompleteUploads, saveIncompleteUploads } from './incompleteUploads';

const KEY = 'studiare.instructor.video-incompleto.v1';

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('subidas incompletas recordadas en la pestaña', () => {
  it('guarda la lista de cada clase y la quita cuando queda vacía', () => {
    expect(readIncompleteUploads('L1')).toEqual([]);
    saveIncompleteUploads('L1', [2, 1]);
    saveIncompleteUploads('L2', [3]);
    expect(readIncompleteUploads('L1')).toEqual([2, 1]);
    expect(readIncompleteUploads('L2')).toEqual([3]);
    saveIncompleteUploads('L1', []);
    expect(readIncompleteUploads('L1')).toEqual([]);
    expect(sessionStorage.getItem(KEY)).toBe('{"L2":[3]}');
  });

  it('lo guardado con otra forma no rompe nada', () => {
    sessionStorage.setItem(KEY, 'no es json');
    expect(readIncompleteUploads('L1')).toEqual([]);
    sessionStorage.setItem(KEY, JSON.stringify({ L1: [1, 'dos', 2.5], L2: 'x' }));
    expect(readIncompleteUploads('L1')).toEqual([1]);
    expect(readIncompleteUploads('L2')).toEqual([]);
  });

  it('con el almacenamiento bloqueado no lanza', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(() => {
      saveIncompleteUploads('L1', [1]);
    }).not.toThrow();
    expect(readIncompleteUploads('L1')).toEqual([]);
  });
});
