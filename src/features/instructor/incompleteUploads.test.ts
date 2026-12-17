// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { readIncompleteUploads, setIncompleteUpload } from './incompleteUploads';

afterEach(() => {
  sessionStorage.clear();
});

describe('subidas incompletas recordadas en la pestaña', () => {
  it('anota por clase, sin repetir, y quita al subir completo', () => {
    expect(readIncompleteUploads('L1')).toEqual([]);
    expect(setIncompleteUpload('L1', 2, true)).toEqual([2]);
    expect(setIncompleteUpload('L1', 2, true)).toEqual([2]);
    expect(setIncompleteUpload('L1', 1, true)).toEqual([2, 1]);
    expect(readIncompleteUploads('L1')).toEqual([2, 1]);
    expect(readIncompleteUploads('L2')).toEqual([]);
    expect(setIncompleteUpload('L1', 2, false)).toEqual([1]);
    expect(setIncompleteUpload('L1', 1, false)).toEqual([]);
    expect(sessionStorage.getItem('studiare.instructor.video-incompleto.v1')).toBe('{}');
  });

  it('lo guardado con otra forma no rompe nada', () => {
    sessionStorage.setItem('studiare.instructor.video-incompleto.v1', 'no es json');
    expect(readIncompleteUploads('L1')).toEqual([]);
    sessionStorage.setItem(
      'studiare.instructor.video-incompleto.v1',
      JSON.stringify({ L1: [1, 'dos', 2.5], L2: 'x' }),
    );
    expect(readIncompleteUploads('L1')).toEqual([1]);
    expect(readIncompleteUploads('L2')).toEqual([]);
  });
});
