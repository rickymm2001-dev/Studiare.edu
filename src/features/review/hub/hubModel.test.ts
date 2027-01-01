// El árbol de mazos de la pantalla unida. Lo que cuenta cada mazo, con cuál se repasa y cómo se agrupan los sueltos
import { describe, expect, it } from 'vitest';
import type { Deck } from '@/data/schemas/decks';
import type { DeckState } from '@/engines/deckState';
import {
  ancestorIds,
  buildHubTree,
  countByDeck,
  decksToMove,
  findNode,
  flatNodes,
  LOOSE_GROUP_ID,
  rowKey,
  splitByState,
  stateIn,
  unfolded,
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

describe('los mazos repartidos por estado', () => {
  const stateOf = (chosen: Record<string, DeckState>) => (id: string) => chosen[id] ?? 'active';
  const rows = (groups: ReturnType<typeof splitByState>) =>
    groups.map(({ state, nodes }) => [state, flatNodes(nodes).map((node) => node.id)]);
  const total = new Map([
    ['clase-a', 3],
    ['clase-b', 4],
    ['x', 2],
    ['y', 5],
  ]);

  it('si todos están igual es un solo grupo con los mismos renglones', () => {
    const tree = build(COURSES, { total });
    const groups = splitByState(tree, stateOf({}), () => 99);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.nodes[0]).toBe(tree[0]);
    // El curso solo junta clases, así que su propio estado no lo saca del grupo de ellas
    const paused = { 'clase-a': 'paused', 'clase-b': 'paused' } as const;
    expect(rows(splitByState(tree, stateOf(paused), () => 0))).toEqual([
      ['paused', ['curso', 'clase-a', 'clase-b']],
    ]);
  });

  it('un curso con clases en dos estados sale en los dos, cada vez con las suyas', () => {
    const tree = build(COURSES, { total, active: total });
    const asked: string[][] = [];
    const groups = splitByState(tree, stateOf({ 'clase-b': 'paused' }), (ids) => {
      asked.push([...ids]);
      return ids.length * 10;
    });
    expect(rows(groups)).toEqual([
      ['active', ['curso', 'clase-a']],
      ['paused', ['curso', 'clase-b']],
    ]);
    expect(groups[0]?.nodes[0]).toMatchObject({
      total: 3,
      active: 3,
      inside: 1,
      due: 10,
      only: ['clase-a'],
    });
    expect(groups[1]?.nodes[0]).toMatchObject({ total: 4, inside: 1, only: ['clase-b'] });
    expect(asked).toEqual([['clase-a'], ['clase-b']]);
  });

  it('un mazo con tarjetas suyas cuenta las suyas en su estado y las de adentro en el de ellas', () => {
    const tree = build([deck('a'), deck('b', 'a')], {
      total: new Map([
        ['a', 2],
        ['b', 7],
      ]),
    });
    const groups = splitByState(tree, stateOf({ b: 'low' }), () => 0);
    expect(groups.map(({ state, nodes }) => [state, nodes[0]?.total, nodes[0]?.only])).toEqual([
      ['active', 2, ['a']],
      ['low', 7, ['b']],
    ]);
  });

  it('el grupo de sueltos también se reparte y se mueve mazo por mazo', () => {
    const decks = [...COURSES, deck('x'), deck('y')];
    const tree = build(decks, { total });
    const states = new Map<string, DeckState>([['y', 'maintenance']]);
    const groups = splitByState(
      tree,
      (id) => states.get(id) ?? 'active',
      () => 0,
    );
    expect(rows(groups)).toEqual([
      ['active', ['curso', 'clase-a', 'clase-b', LOOSE_GROUP_ID, 'x']],
      ['maintenance', [LOOSE_GROUP_ID, 'y']],
    ]);
    const loose = findNode(groups[1]?.nodes ?? [], LOOSE_GROUP_ID);
    expect(loose && decksToMove(decks, loose, 'maintenance', states)).toEqual(['y']);
    const course = findNode(tree, 'curso');
    expect(course && decksToMove(decks, course, 'active', states)).toEqual([
      'curso',
      'clase-a',
      'clase-b',
    ]);
  });

  it('dice cómo está un mazo completo, y con varios estados manda de dónde se abrió', () => {
    const course = findNode(build(COURSES, { total }), 'curso');
    if (course === null) throw new Error('Falta el curso');
    const both = { 'clase-a': 'paused', 'clase-b': 'paused' } as const;
    expect(stateIn(course, stateOf(both), null)).toEqual({ state: 'paused', decks: 2, of: 2 });
    const mixed = { 'clase-b': 'paused' } as const;
    expect(stateIn(course, stateOf(mixed), null)).toEqual({ state: 'active', decks: 1, of: 2 });
    expect(stateIn(course, stateOf(mixed), 'paused')).toEqual({ state: 'paused', decks: 1, of: 2 });
    // Ya no hay ninguna sin prioridad, así que no se queda con ese
    expect(stateIn(course, stateOf(mixed), 'low').state).toBe('active');
  });

  it('cada renglón se abre aparte en su grupo, y sin saber el grupo se abre en todos', () => {
    const before = new Map([[rowKey('curso', 'paused'), false]]);
    const inPaused = unfolded(before, ['curso'], 'paused');
    expect(inPaused.get(rowKey('curso', 'paused'))).toBe(true);
    expect(inPaused.has(rowKey('curso', 'active'))).toBe(false);
    expect(before.get(rowKey('curso', 'paused'))).toBe(false);
    const anywhere = unfolded(before, ['curso']);
    expect(
      [null, 'active', 'paused'].map((state) =>
        anywhere.get(rowKey('curso', state as DeckState | null)),
      ),
    ).toEqual([true, true, true]);
  });
});
