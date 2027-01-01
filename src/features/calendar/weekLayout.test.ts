import { describe, expect, it } from 'vitest';
import { stackBlocks } from './weekLayout';

const at = (item: string, start: number, end: number) => ({ item, start, end });
const seen = (blocks: readonly { item: string; start: number; end: number }[]) =>
  stackBlocks(blocks, 45).map(({ item, lane, lanes, depth, seen: minutes }) => [
    item,
    `${String(lane + 1)} de ${String(lanes)}`,
    depth,
    minutes,
  ]);

describe('stackBlocks', () => {
  it('lo que no se encima ocupa todo el ancho', () => {
    expect(seen([at('b', 660, 720), at('a', 540, 600)])).toEqual([
      ['a', '1 de 1', 0, 60],
      ['b', '1 de 1', 0, 60],
    ]);
  });
  it('lo que empieza casi junto se reparte en carriles', () => {
    expect(seen([at('a', 540, 660), at('b', 540, 600), at('c', 570, 630)])).toEqual([
      ['a', '1 de 3', 0, 120],
      ['b', '2 de 3', 0, 60],
      ['c', '3 de 3', 0, 60],
    ]);
  });
  it('lo que empieza después va encima, y de lo de abajo se sabe cuánto queda a la vista', () => {
    expect(seen([at('a', 540, 780), at('b', 600, 660), at('c', 690, 750)])).toEqual([
      ['a', '1 de 1', 0, 60],
      ['b', '1 de 1', 1, 60],
      // b ya terminó, así que c va sobre a
      ['c', '1 de 1', 1, 60],
    ]);
  });
  it('tres que se encadenan van cada una un poco más a la derecha', () => {
    expect(seen([at('a', 540, 720), at('b', 600, 780), at('c', 660, 840)])).toEqual([
      ['a', '1 de 1', 0, 60],
      ['b', '1 de 1', 1, 60],
      ['c', '1 de 1', 2, 180],
    ]);
  });
});
