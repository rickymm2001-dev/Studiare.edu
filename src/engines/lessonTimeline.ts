/**
 * Los apuntes de una clase por minuto del video (lote D3 de la ola 3 del rediseño de interiores).
 *
 * Qué hace. Ordena las líneas de un apunte por el minuto del video en que se escribieron, dice cuál va
 * sonando y cambia una nota sin tocar las demás. También encuentra la línea que el alumno acaba de
 * empezar a escribir, para atarla a su minuto.
 * Entradas. Las líneas del apunte y su mapa de minutos.
 * Salidas. Notas en orden, el id de la que va sonando, o las líneas del apunte ya cambiadas.
 * Dónde vive el minuto. En Outline.moments, del id de la línea a su parte y su segundo. Es un campo que
 * el esquema estricto del apunte ya tenía, que se sincroniza desde antes y que se junta solo cuando dos
 * dispositivos cambian el mismo apunte. Aquí no se guarda nada en la línea ni se agrega ningún campo.
 * Método
 *   - Una nota es una línea del primer nivel con lo que cuelga de ella. Las líneas vacías no salen
 *   - El lugar de una nota es su minuto. Si ella no tiene, el más temprano de lo que cuelga
 *   - Con el mismo minuto se respeta el orden del apunte. Las que no tienen minuto van al final
 *   - Va sonando la última nota de la parte actual cuyo minuto ya llegó
 *   - El orden del apunte nunca cambia. Por minuto es otra forma de verlo, no otra forma de guardarlo
 * Umbrales. Ninguno.
 */
import { compareMoments, type LessonMoment, type MomentMap } from './lessonMoments';
import { markSpan, parseLine, type OutlineNode } from './outline';
import { convertLine, unwrapHoles, type LineCardKind } from './outlineLine';

/** Una línea que cuelga de una nota, con qué tan adentro va. La primera es 1 */
export interface TimelineLine {
  id: string;
  text: string;
  depth: number;
}

export interface TimelineEntry {
  id: string;
  text: string;
  lines: TimelineLine[];
  /** El minuto que ordena la nota y al que lleva. null si no tiene */
  at: LessonMoment | null;
}

const isBlank = (text: string) => text.trim() === '';

const isEmptyNode = (node: OutlineNode): boolean =>
  isBlank(node.text) && node.children.every(isEmptyNode);

function* walk(
  nodes: readonly OutlineNode[],
  depth = 0,
): Generator<{ node: OutlineNode; depth: number }> {
  for (const node of nodes) {
    yield { node, depth };
    yield* walk(node.children, depth + 1);
  }
}

/** El minuto de la nota, o el más temprano de lo que cuelga de ella */
function momentOfBranch(node: OutlineNode, moments: MomentMap): LessonMoment | null {
  const own = moments[node.id];
  if (own) return own;
  let first: LessonMoment | null = null;
  for (const inside of walk(node.children)) {
    const at = moments[inside.node.id];
    if (at && (first === null || compareMoments(at, first) < 0)) first = at;
  }
  return first;
}

/** Las notas de la clase en el orden del video */
export function lessonTimeline(
  nodes: readonly OutlineNode[],
  moments: MomentMap | undefined,
): TimelineEntry[] {
  const map = moments ?? {};
  const entries = nodes
    .filter((node) => !isEmptyNode(node))
    .map((node) => ({
      id: node.id,
      text: node.text,
      lines: [...walk(node.children, 1)]
        .filter(({ node: line }) => !isBlank(line.text))
        .map(({ node: line, depth }) => ({ id: line.id, text: line.text, depth })),
      at: momentOfBranch(node, map),
    }));
  // El orden de sort es estable, así dos notas del mismo minuto quedan como están en el apunte
  return entries.sort((a, b) => {
    if (a.at === null) return b.at === null ? 0 : 1;
    if (b.at === null) return -1;
    return compareMoments(a.at, b.at);
  });
}

/** La nota que va sonando, o null si el video todavía no llega a ninguna de esa parte */
export function activeEntryId(
  entries: readonly TimelineEntry[],
  now: LessonMoment | null,
): string | null {
  if (now === null) return null;
  let active: string | null = null;
  for (const entry of entries) {
    if (entry.at?.part === now.part && entry.at.seconds <= now.seconds) active = entry.id;
  }
  return active;
}

/** La línea con ese id, en cualquier nivel */
export function findLine(nodes: readonly OutlineNode[], id: string): OutlineNode | null {
  for (const { node } of walk(nodes)) if (node.id === id) return node;
  return null;
}

/** Cambia una línea, en cualquier nivel. Las demás conservan su identidad */
function mapLine(
  nodes: readonly OutlineNode[],
  id: string,
  change: (node: OutlineNode) => OutlineNode,
): OutlineNode[] {
  return nodes.map((node) => {
    if (node.id === id) return change(node);
    if (node.children.length === 0) return node;
    const children = mapLine(node.children, id, change);
    return children.some((child, index) => child !== node.children[index])
      ? { ...node, children }
      : node;
  });
}

/** Agrega una nota al final del apunte. Las líneas vacías del final, como la que deja el editor, se quitan */
export function appendNote(nodes: readonly OutlineNode[], note: OutlineNode): OutlineNode[] {
  let end = nodes.length;
  while (end > 0 && isEmptyNode(nodes[end - 1] as OutlineNode)) end -= 1;
  return [...nodes.slice(0, end), note];
}

/** Cuelga una línea de otra, al final de las que ya tiene. Si la otra ya no está, queda como nota */
export function appendUnder(
  nodes: readonly OutlineNode[],
  parentId: string,
  line: OutlineNode,
): OutlineNode[] {
  if (findLine(nodes, parentId) === null) return appendNote(nodes, line);
  return mapLine(nodes, parentId, (parent) => ({
    ...parent,
    children: appendNote(parent.children, line),
  }));
}

export function editLine(nodes: readonly OutlineNode[], id: string, text: string): OutlineNode[] {
  return mapLine(nodes, id, (node) => (node.text === text ? node : { ...node, text }));
}

/** Quita una nota del primer nivel con todo lo que cuelga de ella */
export function removeNote(nodes: readonly OutlineNode[], id: string): OutlineNode[] {
  return nodes.filter((node) => node.id !== id);
}

/** Regresa una nota borrada a su lugar entre las del primer nivel */
export function putNoteBack(
  nodes: readonly OutlineNode[],
  note: OutlineNode,
  index: number,
): OutlineNode[] {
  return [...nodes.slice(0, index), note, ...nodes.slice(index)];
}

/** Lo escrito en un instante, con sus minutos */
export interface NotesAt {
  nodes: readonly OutlineNode[];
  moments: MomentMap | undefined;
}

/** Los minutos de una nota y de lo que cuelga de ella */
export function momentsOfBranch(note: OutlineNode, moments: MomentMap | undefined): MomentMap {
  const map = moments ?? {};
  return Object.fromEntries(
    [...walk([note])].flatMap(({ node }) => {
      const at = map[node.id];
      return at ? [[node.id, at] as const] : [];
    }),
  );
}

/** Los minutos sin los de una nota y lo que cuelga de ella */
export function momentsWithoutBranch(moments: MomentMap | undefined, note: OutlineNode): MomentMap {
  const gone = new Set([...walk([note])].map(({ node }) => node.id));
  return Object.fromEntries(Object.entries(moments ?? {}).filter(([id]) => !gone.has(id)));
}

/**
 * Los minutos al regresar el apunte a como estaba. Las líneas que se ven antes o después quedan con el minuto de antes.
 * Los de líneas que aquí no se ven, porque llegaron de otro dispositivo, no se tocan
 */
export function momentsAfterUndo(current: NotesAt, back: NotesAt): MomentMap {
  const shown = new Set([...walk(current.nodes), ...walk(back.nodes)].map(({ node }) => node.id));
  const kept = Object.entries(current.moments ?? {}).filter(([id]) => !shown.has(id));
  return { ...Object.fromEntries(kept), ...back.moments };
}

/** Qué le falta a una línea para dar tarjeta. Nada, la respuesta, las líneas de abajo o la pregunta */
export type CardGap = 'complete' | 'answer' | 'below' | 'question' | 'none';

/**
 * Qué tarjeta da una línea así como está. none es que no tiene marca. Con la marca puesta y un lado vacío dice cuál
 * falta, y una con la respuesta abajo está completa cuando ya cuelga algo de ella
 */
export function cardGap(text: string, hasLines: boolean): CardGap {
  const span = markSpan(text);
  if (span.type === 'none') return 'none';
  if (span.type === 'multiline') {
    if (isBlank(text.slice(0, span.start))) return 'question';
    return hasLines ? 'complete' : 'below';
  }
  if (span.type === 'cloze') return parseLine(text).mark.type === 'cloze' ? 'complete' : 'answer';
  const left = isBlank(text.slice(0, span.start));
  const right = isBlank(text.slice(span.end));
  // Al revés, con <<, la pregunta es la de la derecha
  const backward = span.separator === '<<';
  if (backward ? right : left) return 'question';
  return (backward ? left : right) ? 'answer' : 'complete';
}

/**
 * Lo escrito sin la marca a la que le faltó un lado, para que una nota no se quede mostrando los signos. Solo para
 * textos donde cardGap dice answer o question
 */
export function withoutHalfMark(text: string): string {
  const span = markSpan(text);
  const plain =
    span.type === 'none'
      ? text
      : span.type === 'cloze'
        ? unwrapHoles(text)
        : `${text.slice(0, span.start)} ${text.slice(span.end)}`;
  return plain.replace(/\s+/g, ' ').trim();
}

export interface NoteConversion {
  nodes: OutlineNode[];
  /** El texto nuevo de la nota y dónde va el cursor si hay que completarlo */
  text: string;
  cursor: number;
  gap: CardGap;
}

/** Le cambia el tipo de tarjeta a una nota. gap dice si falta escribir algo, para abrirla en ese lugar */
export function convertNote(
  nodes: readonly OutlineNode[],
  id: string,
  kind: LineCardKind | 'none',
  makeId: () => string,
): NoteConversion | null {
  const note = findLine(nodes, id);
  if (note === null) return null;
  const hasLines = note.children.some((child) => !isEmptyNode(child));
  const converted = convertLine(note.text, kind, { hasChildren: hasLines });
  // Una línea hija vacía solo le sirve al cursor del editor. Aquí la respuesta se escribe en el campo de abajo
  const child = converted.child && !isBlank(converted.child.text) ? converted.child : null;
  const next = mapLine(nodes, id, (node) => ({
    ...node,
    text: converted.text,
    children: child
      ? [{ id: makeId(), text: child.text, children: [] }, ...node.children]
      : node.children,
  }));
  return {
    nodes: next,
    text: converted.text,
    cursor: converted.cursor,
    gap: cardGap(converted.text, hasLines || child !== null),
  };
}

/**
 * La línea que se acaba de empezar a escribir, o null. Solo cuenta si fue una y el apunte creció, así pegar varias,
 * deshacer un borrado grande o partir una línea en dos no les pone el minuto de ahora a cosas de antes
 */
export function newlyWrittenLine(
  before: readonly OutlineNode[],
  after: readonly OutlineNode[],
): string | null {
  const known = new Map<string, string>();
  let sizeBefore = 0;
  for (const { node } of walk(before)) {
    known.set(node.id, node.text);
    sizeBefore += node.text.length;
  }
  let sizeAfter = 0;
  let found: string | null = null;
  for (const { node } of walk(after)) {
    sizeAfter += node.text.length;
    if (isBlank(node.text) || !isBlank(known.get(node.id) ?? '')) continue;
    if (found !== null) return null;
    found = node.id;
  }
  return sizeAfter > sizeBefore ? found : null;
}

/** Los ids de las líneas que tienen algo escrito */
export function writtenLineIds(nodes: readonly OutlineNode[]): string[] {
  return [...walk(nodes)].filter(({ node }) => !isBlank(node.text)).map(({ node }) => node.id);
}

/** Los ids de las líneas que no estaban y ahora sí, nuevas o que regresan al deshacer un borrado */
export function arrivedLineIds(
  before: readonly OutlineNode[],
  after: readonly OutlineNode[],
): string[] {
  const known = new Set([...walk(before)].map(({ node }) => node.id));
  return [...walk(after)].filter(({ node }) => !known.has(node.id)).map(({ node }) => node.id);
}

/** En qué minutos difieren dos mapas. null es que esa línea se queda sin minuto. Sirve para deshacer */
export function momentChanges(
  from: MomentMap | undefined,
  to: MomentMap | undefined,
): [string, LessonMoment | null][] {
  const before = from ?? {};
  const after = to ?? {};
  const changes: [string, LessonMoment | null][] = [];
  for (const [id, at] of Object.entries(after)) {
    const old = before[id];
    if (!old || compareMoments(old, at) !== 0) changes.push([id, at]);
  }
  for (const id of Object.keys(before)) if (!(id in after)) changes.push([id, null]);
  return changes;
}
