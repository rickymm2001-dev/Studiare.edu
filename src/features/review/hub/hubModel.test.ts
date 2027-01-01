// El árbol de mazos de la pantalla unida. Lo que cuenta cada mazo, con cuál se repasa y cómo se agrupan los sueltos
import { describe, expect, it } from 'vitest';
import type { Deck } from '@/data/schemas/decks';
import {
  buildHubTree,
  countByDeck,
  findNode,
  flatNodes,
  LOOSE_GROUP_ID,
  type OwnCounts,
} from './hubModel';

const USER = 'alumna';
const deck = (id: string, parentId: string | null = null, extra: Partial<Deck> = {}): Deck => ({
  id,
  name: `Mazo ${id}`,
  description: '',
  ownerId: USER,
  origin: 'manual',
  visibility: 'private',
  isDemo: false,
  createdAt: '2026-10-01T15:00:00.000Z',
  parentId,
  ...extra,
});
const course = (lessonId: string | null) => ({ blockId: 'bloque', lessonId, title: 'Curso' });
/** Mis cursos, con un curso y dos clases */
const COURSES = [
  deck('raiz'),
  deck('curso', 'raiz', { course: course(null) }),
  deck('clase-a', 'curso', { course: course('a') }),
  deck('clase-b', 'curso', { course: course('b') }),
];
const EMPTY = new Map<string, number>();
const counts = (own: Partial<OwnCounts>): OwnCounts => ({
  due: EMPTY,
  fresh: EMPTY,
  seen: EMPTY,
  total: EMPTY,
  active: EMPTY,
  ...own,
});
const build = (
  decks: readonly Deck[],
  own: Partial<OwnCounts> = {},
  unitOf: (id: string) => string = (id) => id,
) => buildHubTree({ decks, counts: counts(own), unitOf, userId: USER, looseName: 'Mis tarjetas' });

describe('buildHubTree', () => {
  it('suma en cada mazo lo de los que tiene adentro', () => {
    const tree = build([deck('a'), deck('b', 'a'), deck('c', 'b')], {
      due: new Map([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]),
      total: new Map([['c', 9]]),
    });
    expect(tree).toHaveLength(1);
    expect(tree[0]).toMatchObject({ id: 'a', due: 6, total: 9, inside: 2 });
    expect(findNode(tree, 'b')).toMatchObject({ due: 5, inside: 1 });
    expect(findNode(tree, 'otro')).toBeNull();
    expect(flatNodes(tree).map((node) => node.id)).toEqual(['a', 'b', 'c']);
  });

  it('un mazo que no se repasa solo dice con cuál', () => {
    const tree = build([deck('a'), deck('b', 'a')], {}, () => 'a');
    expect(findNode(tree, 'a')).toMatchObject({ units: ['a'], reviewedWith: null });
    expect(findNode(tree, 'b')).toMatchObject({
      units: [],
      reviewedWith: { id: 'a', name: 'Mazo a' },
    });
  });

  it('si cada curso se repasa solo, quedan en el primer nivel sin Mis cursos encima', () => {
    expect(build(COURSES).map((node) => node.id)).toEqual(['curso']);
  });

  it('Mis cursos se queda si es lo que se repasa, o si guarda tarjetas propias', () => {
    expect(build(COURSES, {}, () => 'raiz').map((node) => node.id)).toEqual(['raiz']);
    expect(build(COURSES, { total: new Map([['raiz', 1]]) }).map((node) => node.id)).toEqual([
      'raiz',
    ]);
  });

  it('junta los mazos sueltos cuando hay cursos y suma lo que tienen', () => {
    const tree = build([...COURSES, deck('x'), deck('y')], {
      due: new Map([
        ['x', 2],
        ['y', 3],
      ]),
    });
    expect(tree.map((node) => node.id)).toEqual(['curso', LOOSE_GROUP_ID]);
    expect(tree[1]).toMatchObject({
      name: 'Mis tarjetas',
      deck: null,
      units: ['x', 'y'],
      due: 5,
      inside: 2,
    });
  });

  it('con un solo mazo suelto, o sin cursos, no arma grupo', () => {
    expect(build([...COURSES, deck('x')]).map((node) => node.id)).toEqual(['curso', 'x']);
    expect(build([deck('x'), deck('y')]).map((node) => node.id)).toEqual(['x', 'y']);
  });
});

it('countByDeck cuenta cuántas veces sale cada mazo', () => {
  expect([...countByDeck(['a', 'b', 'a'])]).toEqual([
    ['a', 2],
    ['b', 1],
  ]);
});
