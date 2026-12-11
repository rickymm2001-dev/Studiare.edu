// Intérprete mínimo de Markdown para el blog (docs/BLOG.md). Función pura, sin React ni HTML. Convierte el texto en un
// árbol de nodos que la pantalla pinta con elementos de React, uno por uno, así que nada de lo que escriba quien edita
// llega al navegador como HTML. Un <script>, un atributo onclick o un <img> escritos en el texto salen como texto
// literal, porque React los escapa. Un enlace solo vale con http o https. Cualquier otro (javascript:, data:, vbscript:,
// una ruta sin esquema) deja solo el texto del enlace, sin dirección
//
// Lo que entiende, y nada más
//   - Títulos con # (uno a seis). En la entrada el título de la página ya es el h1, así que # sale como h2, ## como h3 y
//     lo demás como h4
//   - Párrafos, separados por una línea en blanco. Un salto de línea dentro del párrafo es un espacio
//   - Listas con viñetas (-, * o +) y numeradas (1. o 1)). Una línea sangrada sigue el elemento anterior
//   - Citas con >
//   - Línea de separación con tres o más guiones o asteriscos solos en la línea
//   - Negritas con **, cursivas con * y código en línea con comillas inversas. Una barra invertida antes de un signo
//     lo deja literal
//   - Enlaces [texto](https://dirección)

export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'code'; value: string }
  /** href ya viene validado y normalizado, siempre http o https */
  | { type: 'link'; href: string; children: InlineNode[] };

export type BlockNode =
  | { type: 'heading'; level: 2 | 3 | 4; children: InlineNode[] }
  | { type: 'paragraph'; children: InlineNode[] }
  | { type: 'list'; ordered: boolean; items: InlineNode[][] }
  | { type: 'quote'; paragraphs: InlineNode[][] }
  | { type: 'rule' };

/** Tope de lo que se interpreta. El servidor ya limita el cuerpo a 60 000 caracteres */
export const MARKDOWN_MAX_CHARS = 100_000;
const MAX_INLINE_DEPTH = 4;
const MAX_URL_CHARS = 2048;

/** El signo que una barra invertida puede dejar literal */
const ESCAPABLE = /[\\`*_{}[\]()#+\-.!>|~<]/;

/**
 * La dirección de un enlace si es http o https y no trae espacios ni caracteres de control, ya normalizada. Si no,
 * null. Se revisa el texto crudo antes de analizarlo, porque el analizador de URL borra en silencio tabuladores y saltos
 * de línea y "java\nscript:" se leería como otra cosa
 */
export function safeHttpUrl(raw: string): string | null {
  const text = raw.trim();
  if (text === '' || text.length > MAX_URL_CHARS) return null;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return null;
  }
  if (!/^https?:\/\//i.test(text)) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username !== '' || url.password !== '' || url.hostname === '') return null;
    return url.href;
  } catch {
    return null;
  }
}

function pushText(nodes: InlineNode[], value: string): void {
  if (value === '') return;
  const last = nodes[nodes.length - 1];
  if (last?.type === 'text') last.value += value;
  else nodes.push({ type: 'text', value });
}

/** Posición del siguiente cierre de énfasis, saltando lo escapado y el código en línea. -1 si no hay */
function findClosing(src: string, from: number, marker: '*' | '**'): number {
  let i = from;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '`') {
      const end = src.indexOf('`', i + 1);
      if (end === -1) return -1;
      i = end + 1;
      continue;
    }
    if (marker === '**' ? src.startsWith('**', i) : ch === '*' && src[i + 1] !== '*') {
      return i;
    }
    i += ch === '*' ? (marker === '**' ? 1 : 2) : 1;
  }
  return -1;
}

function parseInline(src: string, depth: number): InlineNode[] {
  const nodes: InlineNode[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i] ?? '';
    if (ch === '\\' && i + 1 < src.length && ESCAPABLE.test(src[i + 1] ?? '')) {
      pushText(nodes, src[i + 1] ?? '');
      i += 2;
      continue;
    }
    if (ch === '`') {
      const end = src.indexOf('`', i + 1);
      if (end > i + 1) {
        nodes.push({ type: 'code', value: src.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (ch === '[' && depth < MAX_INLINE_DEPTH) {
      const close = src.indexOf(']', i + 1);
      if (close > i + 1 && src[close + 1] === '(') {
        const end = src.indexOf(')', close + 2);
        if (end !== -1) {
          const label = src.slice(i + 1, close);
          const href = safeHttpUrl(src.slice(close + 2, end));
          const children = parseInline(label, depth + 1);
          if (href) nodes.push({ type: 'link', href, children });
          // Una dirección que no vale deja solo el texto, sin enlace
          else for (const child of children) nodes.push(child);
          i = end + 1;
          continue;
        }
      }
    }
    if (ch === '*' && depth < MAX_INLINE_DEPTH) {
      const strong = src.startsWith('**', i);
      const marker = strong ? '**' : '*';
      const start = i + marker.length;
      const end = findClosing(src, start, marker);
      if (end > start) {
        const children = parseInline(src.slice(start, end), depth + 1);
        nodes.push({ type: strong ? 'strong' : 'em', children });
        i = end + marker.length;
        continue;
      }
    }
    pushText(nodes, ch);
    i += 1;
  }
  return nodes;
}

const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^ {0,3}([-*])(?:[ \t]*\1){2,}[ \t]*$/;
const BULLET = /^ {0,3}[-*+][ \t]+(.*)$/;
const NUMBERED = /^ {0,3}\d{1,9}[.)][ \t]+(.*)$/;
const QUOTE = /^ {0,3}>[ \t]?(.*)$/;

function headingLevel(hashes: number): 2 | 3 | 4 {
  return hashes <= 1 ? 2 : hashes === 2 ? 3 : 4;
}

/** Si la línea abre un bloque distinto de un párrafo, para que un párrafo se corte ahí */
function startsBlock(line: string): boolean {
  return (
    HEADING.test(line) ||
    RULE.test(line) ||
    BULLET.test(line) ||
    NUMBERED.test(line) ||
    QUOTE.test(line)
  );
}

/** Interpreta el texto y devuelve sus bloques. Nunca lanza. Un texto vacío da una lista vacía */
export function parseMarkdown(source: string): BlockNode[] {
  const lines = source.slice(0, MARKDOWN_MAX_CHARS).replace(/\r\n?/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const text = heading[2] ?? '';
      if (text !== '') {
        blocks.push({
          type: 'heading',
          level: headingLevel((heading[1] ?? '#').length),
          children: parseInline(text, 0),
        });
      }
      i += 1;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ type: 'rule' });
      i += 1;
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    if (bullet || numbered) {
      const ordered = numbered !== null;
      const marker = ordered ? NUMBERED : BULLET;
      const items: string[] = [];
      while (i < lines.length) {
        const current = lines[i] ?? '';
        const item = marker.exec(current);
        if (item && !RULE.test(current)) {
          items.push(item[1] ?? '');
          i += 1;
        } else if (current.trim() !== '' && /^[ \t]+\S/.test(current) && items.length > 0) {
          // Una línea sangrada sigue el elemento anterior
          const last = items.length - 1;
          items[last] = `${items[last] ?? ''} ${current.trim()}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({
        type: 'list',
        ordered,
        items: items.map((text) => parseInline(text.trim(), 0)),
      });
      continue;
    }
    if (QUOTE.test(line)) {
      const paragraphs: string[][] = [[]];
      while (i < lines.length) {
        const quoted = QUOTE.exec(lines[i] ?? '');
        if (!quoted) break;
        const text = (quoted[1] ?? '').trim();
        if (text === '') paragraphs.push([]);
        else paragraphs[paragraphs.length - 1]?.push(text);
        i += 1;
      }
      blocks.push({
        type: 'quote',
        paragraphs: paragraphs
          .filter((parts) => parts.length > 0)
          .map((parts) => parseInline(parts.join(' '), 0)),
      });
      continue;
    }
    const parts: string[] = [];
    while (i < lines.length) {
      const current = lines[i] ?? '';
      if (current.trim() === '' || (parts.length > 0 && startsBlock(current))) break;
      parts.push(current.trim());
      i += 1;
    }
    blocks.push({ type: 'paragraph', children: parseInline(parts.join(' '), 0) });
  }
  return blocks;
}

/** El texto sin marcas, para descripciones de apoyo. Recorta a max y agrega puntos suspensivos si cortó */
export function markdownPlainText(source: string, max: number): string {
  const flat = (nodes: InlineNode[]): string =>
    nodes
      .map((node) =>
        node.type === 'text' || node.type === 'code' ? node.value : flat(node.children),
      )
      .join('');
  const text = parseMarkdown(source)
    .map((block) => {
      if (block.type === 'heading' || block.type === 'paragraph') return flat(block.children);
      if (block.type === 'list') return block.items.map(flat).join(' ');
      if (block.type === 'quote') return block.paragraphs.map(flat).join(' ');
      return '';
    })
    .filter((part) => part !== '')
    .join(' ');
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}
