// El árbol de mazos de Repasar y Mazos en una sola pantalla. Junta cada mazo con lo que toca hoy y lo que lleva visto,
// contando lo de los mazos que tiene adentro. Sin React, para probarlo solo
import { isEditableDeck, type Deck } from '@/data/schemas/decks';
import { DECK_STATES, decksMovedWith, type DeckState } from '@/engines/deckState';
import { buildDeckTree, rollupCounts, type DeckNode } from '@/engines/deckTree';

/** La clave del grupo de mazos sueltos. No es el ID de ningún mazo y no se guarda */
export const LOOSE_GROUP_ID = 'grupo-mis-tarjetas';

export interface HubNode {
  id: string;
  name: string;
  /** null en el grupo de mazos sueltos, que solo existe en la pantalla */
  deck: Deck | null;
  /** Los mazos que elige la sesión para repasarlo. Vacío si se repasa con el mazo de arriba */
  units: readonly string[];
  /** El mazo con el que se repasa cuando no se puede repasar solo */
  reviewedWith: { id: string; name: string } | null;
  /** Es del alumno y se puede editar */
  editable: boolean;
  /** Las que abre Repasar en este mazo. Si se repasa con el de arriba, las suyas dentro de ese repaso */
  due: number;
  /** Las que nunca ha visto, sin las suspendidas */
  fresh: number;
  seen: number;
  /** Todas sus tarjetas, también las suspendidas */
  total: number;
  /** Las que se pueden estudiar, sin las suspendidas */
  active: number;
  /** Cuántos mazos tiene adentro, a cualquier nivel */
  inside: number;
  children: readonly HubNode[];
  /**
   * Los mazos que cuenta este renglón cuando su curso está repartido entre varios estados. Sin él cuenta todo lo que tiene
   * adentro
   */
  only?: readonly string[];
}

/** Lo que tiene cada mazo por sí mismo, sin contar los de adentro */
export interface OwnCounts {
  fresh: ReadonlyMap<string, number>;
  seen: ReadonlyMap<string, number>;
  total: ReadonlyMap<string, number>;
  active: ReadonlyMap<string, number>;
}

const addUp = (counts: ReadonlyMap<string, number>) =>
  [...counts.values()].reduce((total, value) => total + value, 0);
const sum = (nodes: readonly HubNode[], key: 'fresh' | 'seen' | 'total' | 'active') =>
  nodes.reduce((total, node) => total + node[key], 0);

/**
 * El árbol con sus cifras. Mis cursos solo junta los cursos, así que cuando cada curso se repasa solo no se muestra y los
 * cursos quedan en el primer nivel. Los mazos sueltos del alumno van juntos en un grupo cuando hay dos o más y además hay mazos
 * de cursos, para que sus cursos no se pierdan entre ellos
 */
export function buildHubTree(input: {
  decks: readonly Deck[];
  counts: OwnCounts;
  /** La cola de hoy al repasar esos mazos juntos, contada por mazo. El límite diario vale completo en cada repaso */
  queueOf: (units: readonly string[]) => ReadonlyMap<string, number>;
  /** El mazo por el que la sesión elige cada mazo */
  unitOf: (deckId: string) => string;
  userId: string;
  looseName: string;
}): HubNode[] {
  const { decks, counts, queueOf, unitOf, userId } = input;
  const totals = {
    fresh: rollupCounts(decks, counts.fresh),
    seen: rollupCounts(decks, counts.seen),
    total: rollupCounts(decks, counts.total),
    active: rollupCounts(decks, counts.active),
  };
  const queues = new Map<string, ReadonlyMap<string, number>>();
  const dueOf = (deckId: string, unit: string) => {
    let queue = queues.get(unit);
    if (queue === undefined) {
      queue = rollupCounts(decks, queueOf([unit]));
      queues.set(unit, queue);
    }
    return queue.get(deckId) ?? 0;
  };
  const names = new Map(decks.map((deck) => [deck.id, deck.name]));
  const grow = ({ deck, children }: DeckNode<Deck>): HubNode => {
    const below = children.map(grow);
    const unit = unitOf(deck.id);
    return {
      id: deck.id,
      name: deck.name,
      deck,
      units: unit === deck.id ? [deck.id] : [],
      reviewedWith: unit === deck.id ? null : { id: unit, name: names.get(unit) ?? deck.name },
      editable: isEditableDeck(deck, userId),
      due: dueOf(deck.id, unit),
      fresh: totals.fresh.get(deck.id) ?? 0,
      seen: totals.seen.get(deck.id) ?? 0,
      total: totals.total.get(deck.id) ?? 0,
      active: totals.active.get(deck.id) ?? 0,
      inside: below.reduce((total, node) => total + 1 + node.inside, 0),
      children: below,
    };
  };
  const isCourse = (node: HubNode) => node.deck?.course !== undefined;
  const onlyGroups = (node: HubNode) =>
    !isCourse(node) &&
    node.children.some(isCourse) &&
    node.children.every((child) => child.units.length > 0) &&
    node.total === sum(node.children, 'total');
  const roots = buildDeckTree(decks)
    .map(grow)
    .flatMap((node) => (onlyGroups(node) ? node.children : [node]));
  const isLoose = (node: HubNode) =>
    node.editable && !isCourse(node) && !node.children.some(isCourse);
  const loose = roots.filter(isLoose);
  const rest = roots.filter((node) => !isLoose(node));
  const hasCourses = rest.some((node) => isCourse(node) || node.children.some(isCourse));
  if (!hasCourses || loose.length < 2) return [...rest, ...loose];
  const looseUnits = loose.flatMap((node) => node.units);
  return [
    ...rest,
    {
      id: LOOSE_GROUP_ID,
      name: input.looseName,
      deck: null,
      units: looseUnits,
      reviewedWith: null,
      editable: false,
      due: addUp(queueOf(looseUnits)),
      fresh: sum(loose, 'fresh'),
      seen: sum(loose, 'seen'),
      total: sum(loose, 'total'),
      active: sum(loose, 'active'),
      inside: loose.reduce((total, node) => total + 1 + node.inside, 0),
      children: loose,
    },
  ];
}

/** El nodo de un mazo, a cualquier nivel */
export function findNode(nodes: readonly HubNode[], id: string): HubNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    const below = findNode(node.children, id);
    if (below) return below;
  }
  return null;
}

/** Los mazos que contienen a ese, de afuera hacia adentro. Vacío si es de primer nivel o no está */
export function ancestorIds(nodes: readonly HubNode[], id: string): string[] {
  for (const node of nodes) {
    if (node.children.some((child) => child.id === id)) return [node.id];
    const below = ancestorIds(node.children, id);
    if (below.length > 0) return [node.id, ...below];
  }
  return [];
}

/**
 * La clave de un renglón. Un curso con clases en varios estados sale en varios grupos, y en cada uno se abre y se marca
 * aparte. Sin estado, la lista no está repartida
 */
export const rowKey = (id: string, state?: DeckState | null): string =>
  state ? `${state} ${id}` : id;

/** Lo desplegado, con esos mazos abiertos en el grupo from. Si no se sabe en cuál salen, en todos */
export function unfolded(
  toggled: ReadonlyMap<string, boolean>,
  ids: readonly string[],
  from: DeckState | null = null,
): Map<string, boolean> {
  const next = new Map(toggled);
  for (const id of ids) {
    for (const state of from ? [from] : [null, ...DECK_STATES]) next.set(rowKey(id, state), true);
  }
  return next;
}

/** Todos los nodos en el orden en que se ven */
export function flatNodes(nodes: readonly HubNode[]): HubNode[] {
  return nodes.flatMap((node) => [node, ...flatNodes(node.children)]);
}

/** Cuántas veces sale cada mazo en una lista de tarjetas */
export function countByDeck(deckIds: Iterable<string>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const id of deckIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

/** Los mazos de un estado, en el orden y con la forma del árbol */
export interface StateGroup {
  state: DeckState;
  nodes: readonly HubNode[];
}

type StateOf = (deckId: string) => DeckState;

/** Lo que el mazo tiene por sí mismo, sin los de adentro */
const own = (node: HubNode, key: 'fresh' | 'seen' | 'total' | 'active') =>
  node[key] - sum(node.children, key);

/** El curso que solo junta clases no tiene tarjetas suyas, y entonces su estado es el de sus clases */
const standsAlone = (node: HubNode) =>
  node.deck !== null && (node.children.length === 0 || own(node, 'total') > 0);

/** Los mazos con tarjetas que cuenta un renglón, el suyo y los de adentro */
function countedDecks(node: HubNode): string[] {
  return (
    node.only?.slice() ?? [
      ...(standsAlone(node) ? [node.id] : []),
      ...node.children.flatMap(countedDecks),
    ]
  );
}

/**
 * El árbol repartido por estado, sin los estados que nadie usa. Un curso con clases en varios estados sale en cada uno, y
 * ahí solo cuenta las clases que están así. dueIn dice cuántas tocan hoy al repasar juntos solo esos mazos
 */
export function splitByState(
  tree: readonly HubNode[],
  stateOf: StateOf,
  dueIn: (deckIds: readonly string[]) => number,
): StateGroup[] {
  const take = (node: HubNode, state: DeckState): HubNode | null => {
    const children = node.children.flatMap((child) => take(child, state) ?? []);
    const mine = standsAlone(node);
    const isHere = mine && stateOf(node.id) === state;
    if (!isHere && children.length === 0) return null;
    const isWhole =
      mine === isHere &&
      children.length === node.children.length &&
      children.every((child, index) => child === node.children[index]);
    if (isWhole) return node;
    const only = [...(isHere ? [node.id] : []), ...children.flatMap(countedDecks)];
    const count = (key: 'fresh' | 'seen' | 'total' | 'active') =>
      (isHere ? own(node, key) : 0) + sum(children, key);
    return {
      ...node,
      due: dueIn(only),
      fresh: count('fresh'),
      seen: count('seen'),
      total: count('total'),
      active: count('active'),
      inside: children.reduce((total, child) => total + 1 + child.inside, 0),
      children,
      only,
    };
  };
  return DECK_STATES.map((state) => ({
    state,
    nodes: tree.flatMap((node) => take(node, state) ?? []),
  })).filter((group) => group.nodes.length > 0);
}

/**
 * Cómo está un mazo y cuántos de los suyos están así. Con clases en varios estados vale preferred, que es el grupo desde
 * donde se abrió, y si ya no hay ninguna así, el del mazo
 */
export function stateIn(
  node: HubNode,
  stateOf: StateOf,
  preferred: DeckState | null,
): { state: DeckState; decks: number; of: number } {
  const states = countedDecks(node).map(stateOf);
  const has = (state: DeckState | null): state is DeckState =>
    state !== null && states.includes(state);
  const first = states[0];
  const state = has(preferred)
    ? preferred
    : first !== undefined && (states.every((other) => other === first) || !has(stateOf(node.id)))
      ? first
      : stateOf(node.id);
  return {
    state,
    decks: states.filter((other) => other === state).length,
    of: states.length,
  };
}

/** Los mazos que cambian al mover un renglón de un estado a otro. El grupo de sueltos mueve los de cada mazo */
export function decksToMove(
  decks: readonly Deck[],
  node: HubNode,
  from: DeckState,
  states: ReadonlyMap<string, DeckState>,
): string[] {
  const roots = node.deck === null ? node.children : [node];
  return roots.flatMap((root) => decksMovedWith(decks, root.id, from, states));
}
