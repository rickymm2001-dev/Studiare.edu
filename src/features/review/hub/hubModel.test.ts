// El árbol de mazos de la pantalla unida. Lo que cuenta cada mazo, con cuál se repasa y cómo se agrupan los sueltos
import { describe, expect, it } from 'vitest';
import type { Deck } from '@/data/schemas/decks';
import {
  ancestorIds,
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
  fresh: EMPTY,
  seen: EMPTY,
  total: EMPTY,
  active: EMPTY,
  ...own,
});
const build = (
  decks: readonly Deck[],
  { due = EMPTY, ...own }: Partial<OwnCounts> & { due?: ReadonlyMap<string, number> } = {},
  unitOf: (id: string) => string = (id) => id,
) =>
  buildHubTree({
    decks,
    counts: counts(own),
    queueOf: () => due,
    unitOf,
    userId: USER,
    looseName: 'Mis tarjetas',
  });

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

  it('cada mazo cuenta su propia cola, y el que va con otro, su parte en la de ese', () => {
    const asked: string[] = [];
    const tree = buildHubTree({
      decks: [deck('a'), deck('b', 'a'), deck('c')],
      counts: counts({}),
      queueOf: (units) => {
        asked.push(units.join());
        return units.includes('a')
          ? new Map([
              ['a', 4],
              ['b', 1],
            ])
          : new Map([['c', 20]]);
      },
      unitOf: (id) => (id === 'b' ? 'a' : id),
      userId: USER,
      looseName: 'Mis tarjetas',
    });
    expect(flatNodes(tree).map((node) => [node.id, node.due])).toEqual([
      ['a', 5],
      ['b', 1],
      ['c', 20],
    ]);
    // Una sola cola por mazo que se repasa
    expect(asked).toEqual(['a', 'c']);
  });

  it('dice qué mazos contienen a otro', () => {
    const tree = build([deck('a'), deck('b', 'a'), deck('c', 'b')]);
    expect(ancestorIds(tree, 'c')).toEqual(['a', 'b']);
    expect(ancestorIds(tree, 'a')).toEqual([]);
    expect(ancestorIds(tree, 'otro')).toEqual([]);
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
