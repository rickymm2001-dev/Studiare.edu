// Texto plano a HTML de tarjeta y de vuelta. Lo usan las tarjetas de preguntas falladas, que salen del
// banco, y las que escribe el alumno a mano. Todo se escapa antes de entrar a una tarjeta, que es
// HTML, y solo se usan las etiquetas p y br de la lista corta del saneador (14.3). La única otra es el
// span con lang="en" de los fragmentos en inglés que se piden (B13), para que el lector de pantalla los
// diga en inglés.

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

/**
 * Deja el texto como lo guarda una tarjeta. Las líneas en blanco separan párrafos, los extremos de
 * cada párrafo se recortan y los párrafos vacíos se quitan. Los saltos simples se conservan
 */
export function normalizeText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n[^\S\n]*(?:\n[^\S\n]*)+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .join('\n\n');
}

/**
 * Los fragmentos en inglés listos para buscarse en un párrafo. Cada uno se parte en sus propios párrafos, sin
 * espacios de más, y los de menos de 3 caracteres se dejan fuera para no marcar una letra suelta. Los más
 * largos van primero, así un fragmento que contiene a otro gana
 */
function englishPieces(english: readonly string[]): string[] {
  const pieces = english.flatMap((part) => normalizeText(part).split('\n\n'));
  return [
    ...new Set(pieces.map((piece) => piece.trim()).filter((piece) => piece.length >= 3)),
  ].sort((a, b) => b.length - a.length);
}

/** Un párrafo escapado, con cada fragmento en inglés que aparece tal cual dentro de un span con lang */
function paragraphHtml(paragraph: string, pieces: readonly string[]): string {
  let html = '';
  let from = 0;
  while (from < paragraph.length) {
    // La aparición más temprana desde donde va, y a igual lugar la del fragmento más largo
    let at = -1;
    let found = '';
    for (const piece of pieces) {
      const index = paragraph.indexOf(piece, from);
      if (index >= 0 && (at < 0 || index < at || (index === at && piece.length > found.length))) {
        at = index;
        found = piece;
      }
    }
    if (at < 0) break;
    html += `${escapeHtml(paragraph.slice(from, at))}<span lang="en">${escapeHtml(found)}</span>`;
    from = at + found.length;
  }
  return `${html}${escapeHtml(paragraph.slice(from))}`.replace(/\n/g, '<br>');
}

/**
 * Texto plano a párrafos. Una línea en blanco separa párrafos y un salto simple es un br. Los fragmentos de
 * english que están tal cual en el texto van en un span con lang="en" (B13). Lo que el alumno cambió ya no
 * es el fragmento y queda sin marca, que es lo conservador: nunca se marca como inglés lo que escribió él
 */
export function textToHtml(text: string, english: readonly string[] = []): string {
  const normalized = normalizeText(text);
  if (normalized === '') return '';
  const pieces = englishPieces(english);
  return normalized
    .split('\n\n')
    .map((paragraph) => `<p>${paragraphHtml(paragraph, pieces)}</p>`)
    .join('');
}

const UNESCAPES: Readonly<Record<string, string>> = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&amp;': '&',
};

const unescapeHtml = (text: string) =>
  text.replace(/&(?:lt|gt|quot|#39|amp);/g, (entity) => UNESCAPES[entity] ?? entity);

/** Cualquier etiqueta que no sea de las que escribe textToHtml (p, br y el span del inglés) */
const IMPORTED_TAG = /<\/?(?!(?:p|br|span)\b)[a-z][a-z0-9]*\b[^>]*>/i;
/** Etiquetas que se ven al estudiar y que el texto plano no puede guardar */
const FORMAT_TAG =
  /<(?:b|strong|i|em|u|sub|sup|mark|ul|ol|li|table|thead|tbody|tr|th|td|h3|h4|blockquote)\b/i;
const IMAGE_TAG = /<img\b/i;

/** Lo que una tarjeta pierde si se guarda como texto plano. Las importadas de Anki traen formato e imágenes */
export function formatLossOf(html: string): { format: boolean; image: boolean } {
  return { format: FORMAT_TAG.test(html), image: IMAGE_TAG.test(html) };
}

// Marcas de un solo carácter, del área de uso privado, que el texto de una tarjeta no trae. BREAK es un salto de línea y PARAGRAPH una línea en blanco
const BREAK = '\uE000';
const PARAGRAPH = '\uE001';

/**
 * El HTML de una tarjeta importada (la lista de cardHtml.ts) como texto que se puede leer y editar. Cada div, renglón
 * de tabla, título o cita va en su línea, cada elemento de lista lleva su viñeta, las celdas se separan con una barra y
 * el resto de las etiquetas se quita y deja sus palabras. Las imágenes no tienen texto y se van
 */
function importedHtmlToText(html: string): string {
  const text = html
    // Si el texto trajera una de las marcas, se quita para que no se confunda con un corte
    .replace(/[\uE000\uE001]/g, '')
    // En HTML un salto de línea del código es solo un espacio
    .replace(/\s+/g, ' ')
    // Un br al final de un renglón con texto no se ve, el renglón ya corta ahí
    .replace(/([^>\s])\s*<br\s*\/?>\s*(?=<\/(?:div|p|li|td|th|h3|h4|blockquote)>)/gi, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/t[dh]>\s*<t[dh]\b[^>]*>/gi, ' | ')
    .replace(/<li\b[^>]*>/gi, `${BREAK}• `)
    .replace(/<\/?p\b[^>]*>/gi, PARAGRAPH)
    .replace(/<\/?(?:div|ul|ol|li|table|thead|tbody|tr|h3|h4|blockquote)\b[^>]*>/gi, BREAK)
    .replace(/<\/?[a-z][a-z0-9]*\b[^>]*>/gi, '')
    // Varias marcas seguidas son un solo corte. Con un párrafo entre ellas, el corte es una línea en blanco
    .replace(/ *[\uE000\uE001][\uE000\uE001 ]*/g, (run) =>
      run.includes(PARAGRAPH) ? '\n\n' : '\n',
    )
    .replace(/&nbsp;/g, ' ');
  return unescapeHtml(text)
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Lo contrario de textToHtml, para volver a editar una tarjeta. Los span con lang del inglés se quitan y quedan sus
 * palabras, así el editor no muestra etiquetas. Una tarjeta importada trae más etiquetas (negritas, listas, tablas,
 * imágenes) y pasa por importedHtmlToText, que tampoco deja ninguna a la vista
 */
export function htmlToText(html: string): string {
  if (IMPORTED_TAG.test(html)) return importedHtmlToText(html);
  return unescapeHtml(
    html
      .replace(/<\/?span(?: lang="[a-z]{2}(?:-[a-z]{2})?")?>/gi, '')
      .replace(/<\/p>\s*<p>/g, '\n\n')
      .replace(/<\/?p>/g, '')
      .replace(/<br\s*\/?>/g, '\n'),
  );
}
