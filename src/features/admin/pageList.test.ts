import { describe, expect, it } from 'vitest';
import { pageList } from './pageList';

describe('pageList', () => {
  it('muestra todas cuando caben', () => {
    expect(pageList(0, 1)).toEqual([0]);
    expect(pageList(3, 6)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('deja los cuatro primeros y el último al empezar', () => {
    expect(pageList(0, 14)).toEqual([0, 1, 2, 3, null, 13]);
  });

  it('acompaña a la página actual en medio y al final', () => {
    expect(pageList(6, 14)).toEqual([0, null, 5, 6, 7, null, 13]);
    expect(pageList(13, 14)).toEqual([0, null, 10, 11, 12, 13]);
  });
});
