// Lo que enseña la lista de apuntes, sin React. Las filas con sus líneas y sus tarjetas, las carpetas, que salen de la
// materia de cada apunte y no se guardan en ningún lado, y lo que se alcanza a leer de un apunte en su hoja
import type { Outline } from '@/data/schemas/outlines';
import { maskCloze } from '@/engines/cloze';
import {
  cardCountOf,
  countNodes,
  firstBlankLine,
  normalizeTitle,
  parseLine,
  planCards,
  type OutlineNode,
} from '@/engines/outline';
import { subjectTone, type SubjectTone } from '@/ui/tones';

export interface OutlineRow {
  outline: Outline;
  lines: number;
  cards: number;
}

export const touchedAt = (outline: Pick<Outline, 'updatedAt' | 'createdAt'>): string =>
  outline.updatedAt ?? outline.createdAt;

/** Las filas de la lista, con lo que se tocó más reciente primero */
export function outlineRows(outlines: readonly Outline[]): OutlineRow[] {
  return [...outlines]
    .sort((a, b) => touchedAt(b).localeCompare(touchedAt(a)))
    .map((outline) => ({
      outline,
      lines: countNodes(outline.nodes),
      cards: planCards(outline.nodes).plans.reduce((sum, plan) => sum + cardCountOf(plan.draft), 0),
    }));
}

/** La carpeta de los apuntes sin materia. Ninguna materia puede llamarse así, porque lleva guion bajo al inicio */
export const LOOSE_FOLDER = '_sueltos';

export interface OutlineFolder {
  key: string;
  /** El nombre de la materia. Vacío en la de los apuntes sin materia */
  name: string;
  rows: OutlineRow[];
}

/** La materia que el alumno le puso al apunte, o el curso de la clase de donde salió. Vacío si no tiene */
export function folderNameOf(outline: Pick<Outline, 'subject' | 'lesson'>): string {
  if (outline.subject?.kind === 'free') return outline.subject.name.trim();
  return outline.lesson?.courseTitle.trim() ?? '';
}

export function folderKeyOf(outline: Pick<Outline, 'subject' | 'lesson'>): string {
  const name = folderNameOf(outline);
  return name === '' ? LOOSE_FOLDER : normalizeTitle(name);
}

/** El tono de una carpeta, el mismo que lleva esa materia en el resto de la app */
export const folderTone = (key: string): SubjectTone =>
  subjectTone(key === LOOSE_FOLDER ? null : key.replace(/ /g, '-'));

/** Las carpetas en orden alfabético, con los sueltos al final. Dos materias que solo cambian en acentos son la misma */
export function outlineFolders(rows: readonly OutlineRow[]): OutlineFolder[] {
  const folders = new Map<string, OutlineFolder>();
  for (const row of rows) {
    const key = folderKeyOf(row.outline);
    const found = folders.get(key);
    if (found) found.rows.push(row);
    else folders.set(key, { key, name: folderNameOf(row.outline), rows: [row] });
  }
  return [...folders.values()].sort((a, b) => {
    if (a.key === LOOSE_FOLDER) return 1;
    if (b.key === LOOSE_FOLDER) return -1;
    return a.name.localeCompare(b.name, 'es');
  });
}

export interface PreviewLine {
  id: string;
  /** La pregunta de una tarjeta. Va en negritas */
  strong: string;
  rest: string;
}

const hasText = (nodes: readonly OutlineNode[]): boolean =>
  nodes.some((node) => node.text.trim() !== '' || hasText(node.children));

function previewOf(node: OutlineNode): PreviewLine {
  const { mark, plain } = parseLine(node.text);
  switch (mark.type) {
    case 'forward':
    case 'both':
      return { id: node.id, strong: mark.left, rest: mark.right };
    case 'backward':
      return { id: node.id, strong: mark.right, rest: mark.left };
    case 'multiline':
      return { id: node.id, strong: mark.front, rest: '' };
    case 'cloze':
      return { id: node.id, strong: '', rest: maskCloze(mark.text) };
    case 'none':
      return { id: node.id, strong: '', rest: plain };
  }
}

/** Las primeras líneas con texto. Una sección de plantilla con todo en blanco debajo no dice nada y se salta */
export function previewLines(nodes: readonly OutlineNode[], limit: number): PreviewLine[] {
  const found: PreviewLine[] = [];
  const visit = (list: readonly OutlineNode[]) => {
    for (const node of list) {
      if (found.length >= limit) return;
      if (node.children.length > 0 && !hasText(node.children)) continue;
      if (node.text.trim() !== '') found.push(previewOf(node));
      visit(node.children);
    }
  };
  visit(nodes);
  return found.slice(0, limit);
}

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** Hoy, ayer o la fecha corta. El año solo sale cuando no es el de hoy */
export function touchedLabel(
  iso: string,
  words: { today: string; yesterday: string },
  now: Date = new Date(),
): string {
  const date = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days === 0) return words.today;
  if (days === 1) return words.yesterday;
  return date.toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/** Dónde seguir escribiendo en un apunte, su primera línea en blanco o, si no hay, la última. Null sin líneas */
export function resumeLine(nodes: readonly OutlineNode[]): string | null {
  const blank = firstBlankLine(nodes);
  if (blank !== null) return blank;
  let last = nodes.at(-1);
  while (last && last.children.length > 0) last = last.children.at(-1);
  return last?.id ?? null;
}

/** El texto de cada línea por su id */
export function lineTexts(nodes: readonly OutlineNode[], into = new Map<string, string>()) {
  for (const node of nodes) {
    into.set(node.id, node.text);
    lineTexts(node.children, into);
  }
  return into;
}
