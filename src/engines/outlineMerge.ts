/**
 * Unión de dos versiones de un apunte sin perder texto.
 *
 * Qué hace. Junta lo que hay guardado (theirs) con lo que se quiere guardar (mine) partiendo de lo que
 * las dos conocían (base). Con base vacía son dos apuntes escritos por separado y se conservan los dos.
 * Entradas. Tres árboles de líneas y una fábrica de IDs.
 * Salidas. El árbol unido y los IDs de mine que se guardaron como copia.
 * Método. Se parte de theirs. Una línea que solo cambió un lado toma ese cambio. Si cambiaron las dos,
 * se quedan las dos, la de mine como copia junto a la otra. Lo que un lado borró y el otro no tocó, se
 * borra.
 */
import { OutlineSchema, type Outline } from '@/data/schemas/outlines';
import type { OutlineNode } from './outlineLimits';

export interface NodeMerge {
  nodes: OutlineNode[];
  /** ID de la línea en mine a ID de la copia que quedó en el árbol unido */
  renamed: Map<string, string>;
}

/** Si alguna línea tiene algo escrito */
export function hasWrittenText(nodes: readonly OutlineNode[]): boolean {
  return nodes.some((node) => node.text.trim() !== '' || hasWrittenText(node.children));
}

/** El mismo árbol con los IDs cambiados según el mapa */
export function renameNodes(
  nodes: readonly OutlineNode[],
  renamed: ReadonlyMap<string, string>,
): OutlineNode[] {
  return nodes.map((node) => ({
    id: renamed.get(node.id) ?? node.id,
    text: node.text,
    children: renameNodes(node.children, renamed),
  }));
}

function indexOfTexts(nodes: readonly OutlineNode[], into = new Map<string, string>()) {
  for (const node of nodes) {
    into.set(node.id, node.text);
    indexOfTexts(node.children, into);
  }
  return into;
}

export function mergeOutlineNodes(
  base: readonly OutlineNode[],
  theirs: readonly OutlineNode[],
  mine: readonly OutlineNode[],
  makeId: () => string,
): NodeMerge {
  const baseText = indexOfTexts(base);
  const mineText = indexOfTexts(mine);
  const renamed = new Map<string, string>();

  // Lo que mine borró y theirs no tocó se va. Una línea con hijas que se quedan no se borra
  const prune = (nodes: readonly OutlineNode[]): OutlineNode[] =>
    nodes.flatMap((node) => {
      const children = prune(node.children);
      const deletedByMine =
        !mineText.has(node.id) && baseText.get(node.id) === node.text && children.length === 0;
      return deletedByMine ? [] : [{ id: node.id, text: node.text, children }];
    });

  const result = prune(theirs);
  const present = new Map<string, { node: OutlineNode; siblings: OutlineNode[] }>();
  const register = (nodes: OutlineNode[]) => {
    for (const node of nodes) {
      present.set(node.id, { node, siblings: nodes });
      register(node.children);
    }
  };
  register(result);

  const apply = (nodes: readonly OutlineNode[], into: OutlineNode[]) => {
    for (const node of nodes) {
      const found = present.get(node.id);
      const before = baseText.get(node.id);
      if (found) {
        const stored = found.node.text;
        if (stored !== node.text && before !== node.text) {
          if (before === stored) {
            found.node.text = node.text;
          } else if (node.text.trim() !== '') {
            const copy = { id: makeId(), text: node.text, children: [] };
            found.siblings.splice(found.siblings.indexOf(found.node) + 1, 0, copy);
            renamed.set(node.id, copy.id);
          }
        }
        apply(node.children, found.node.children);
      } else if (before === node.text) {
        // theirs la borró y aquí no se tocó. Sus hijas nuevas suben un nivel
        apply(node.children, into);
      } else {
        const added: OutlineNode = { id: node.id, text: node.text, children: [] };
        apply(node.children, added.children);
        if (added.text.trim() !== '' || added.children.length > 0) {
          into.push(added);
          present.set(added.id, { node: added, siblings: into });
        }
      }
    }
  };
  apply(mine, result);
  return { nodes: result, renamed };
}

export type ParallelMerge =
  /** No aplica. Manda la regla de siempre, la fecha más nueva */
  | { kind: 'not_parallel' }
  /** Se guarda este apunte en este navegador */
  | { kind: 'take'; value: Outline }
  /** La unión no cabe en los límites del apunte. Lo de este navegador se queda como está */
  | { kind: 'keep_local' };

/**
 * El apunte de una clase tiene un ID fijo, así que dos dispositivos pueden crearlo por separado. Se
 * reconocen porque su fecha de creación es distinta. En ese caso no gana la fecha, se juntan
 */
export function mergeParallelOutline(
  local: Outline,
  remote: Outline,
  makeId: () => string,
  now: Date,
): ParallelMerge {
  if (!local.lesson || !remote.lesson || local.deletedAt || remote.deletedAt) {
    return { kind: 'not_parallel' };
  }
  if (local.createdAt === remote.createdAt) return { kind: 'not_parallel' };
  const { nodes, renamed } = mergeOutlineNodes([], remote.nodes, local.nodes, makeId);
  const moments = { ...remote.moments };
  let addedMoments = false;
  const merged = indexOfTexts(nodes);
  for (const [id, moment] of Object.entries(local.moments ?? {})) {
    const target = renamed.get(id) ?? id;
    if (!merged.has(target) || moments[target]) continue;
    moments[target] = moment;
    addedMoments = true;
  }
  if (!addedMoments && JSON.stringify(nodes) === JSON.stringify(remote.nodes)) {
    return { kind: 'take', value: remote };
  }
  // La fecha queda por delante de las dos para que el servidor acepte la unión
  const after = Math.max(
    now.getTime(),
    Date.parse(local.updatedAt ?? local.createdAt) + 1,
    Date.parse(remote.updatedAt ?? remote.createdAt) + 1,
  );
  const value = OutlineSchema.safeParse({
    ...remote,
    nodes,
    ...(Object.keys(moments).length > 0 ? { moments } : {}),
    updatedAt: new Date(after).toISOString(),
  });
  return value.success ? { kind: 'take', value: value.data } : { kind: 'keep_local' };
}
