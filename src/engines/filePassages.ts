/**
 * Pasajes de un archivo del alumno (tarjetas desde tus archivos, D-085 opción B).
 *
 * Qué hace. Parte el texto de un archivo en pasajes cortos con su origen (página, diapositiva o párrafo), para que el
 * alumno elija de cuáles salen tarjetas. Revisa que una cita sea literal del pasaje y arma el texto que viaja a la IA
 * con solo los pasajes elegidos.
 * Entradas. Unidades de texto ya leídas del archivo (una página, una diapositiva o un párrafo).
 * Salidas. Pasajes con id estable, su origen y su texto, y si se cortó por los topes.
 * Método. Junta párrafos de la misma página o diapositiva hasta el largo de un pasaje. Los párrafos sueltos de un
 * documento o de un texto se juntan hasta un largo mínimo para no dar cientos de pasajes de un renglón. Un párrafo
 * demasiado largo se parte por oraciones.
 * Umbrales. PASSAGE_LIMITS, juicio de diseño ajustable.
 */
import { containsQuote } from './grounding';

export type UnitKind = 'page' | 'slide' | 'paragraph';

/** Un pedazo del archivo con su lugar. Una página o una diapositiva pueden traer varios párrafos */
export interface TextUnit {
  kind: UnitKind;
  number: number;
  text: string;
}

export interface Passage {
  id: string;
  kind: UnitKind;
  /** Primera página, diapositiva o párrafo del pasaje */
  from: number;
  /** Última. Igual a from si es una sola */
  to: number;
  /** Párrafos separados por una línea en blanco */
  text: string;
}

export interface PassageLimits {
  /** Largo máximo de un pasaje */
  maxPassageChars: number;
  /** Los párrafos sueltos se juntan hasta este largo */
  minPassageChars: number;
  maxPassages: number;
  /** Texto total que se conserva del archivo */
  maxTotalChars: number;
  /** Pasajes que se mandan juntos a la IA en una sola propuesta */
  maxAiPassages: number;
}

export const PASSAGE_LIMITS: PassageLimits = {
  maxPassageChars: 1200,
  minPassageChars: 400,
  maxPassages: 300,
  maxTotalChars: 300_000,
  maxAiPassages: 12,
};

/** Largo mínimo de una cita hecha a mano */
export const MIN_MANUAL_QUOTE_CHARS = 3;

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Los párrafos de un texto, separados por renglones en blanco */
export function paragraphsOfText(text: string): string[] {
  return text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n\s*\r?\n/)
    .map(clean)
    .filter((paragraph) => paragraph !== '');
}

/** Un texto pegado o un archivo de texto, un párrafo por unidad */
export function unitsFromText(text: string): TextUnit[] {
  return paragraphsOfText(text).map((paragraph, index) => ({
    kind: 'paragraph',
    number: index + 1,
    text: paragraph,
  }));
}

/** Un documento ya partido en párrafos, como uno de Word */
export function unitsFromParagraphs(paragraphs: readonly string[]): TextUnit[] {
  return paragraphs
    .map(clean)
    .filter((paragraph) => paragraph !== '')
    .map((paragraph, index) => ({ kind: 'paragraph', number: index + 1, text: paragraph }));
}

/** Páginas o diapositivas con su número. Cada párrafo es una unidad con el número de su página */
export function unitsFromNumbered(
  kind: 'page' | 'slide',
  items: readonly { number: number; paragraphs: readonly string[] }[],
): TextUnit[] {
  return items.flatMap((item) =>
    item.paragraphs
      .map(clean)
      .filter((paragraph) => paragraph !== '')
      .map((paragraph) => ({ kind, number: item.number, text: paragraph })),
  );
}

/** Parte un párrafo largo por oraciones, y una oración demasiado larga por el último espacio */
export function splitLong(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const pieces: string[] = [];
  let current = '';
  const push = () => {
    if (current !== '') pieces.push(current);
    current = '';
  };
  for (const sentence of text.split(/(?<=[.!?;])\s+/)) {
    let rest = sentence;
    while (rest.length > max) {
      push();
      const cut = rest.lastIndexOf(' ', max);
      const at = cut > max / 2 ? cut : max;
      pieces.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest === '') continue;
    if (current === '') current = rest;
    else if (current.length + 1 + rest.length <= max) current += ` ${rest}`;
    else {
      push();
      current = rest;
    }
  }
  push();
  return pieces;
}

/** Arma los pasajes. Se cortan al llegar al tope de pasajes o de texto, y truncated lo dice */
export function buildPassages(
  units: readonly TextUnit[],
  limits: PassageLimits = PASSAGE_LIMITS,
): { passages: Passage[]; truncated: boolean } {
  const passages: Passage[] = [];
  let total = 0;
  let truncated = false;
  let current: Omit<Passage, 'id'> | null = null;
  const close = () => {
    if (!current) return true;
    if (passages.length >= limits.maxPassages) return false;
    passages.push({ id: `pasaje-${passages.length + 1}`, ...current });
    current = null;
    return true;
  };
  outer: for (const unit of units) {
    for (const piece of splitLong(unit.text, limits.maxPassageChars)) {
      if (total + piece.length > limits.maxTotalChars) {
        truncated = true;
        break outer;
      }
      total += piece.length;
      const fits =
        current !== null &&
        current.kind === unit.kind &&
        current.text.length + 2 + piece.length <= limits.maxPassageChars &&
        (unit.kind === 'paragraph'
          ? current.text.length < limits.minPassageChars
          : current.to === unit.number);
      if (fits && current) {
        current.text += `\n\n${piece}`;
        current.to = unit.number;
        continue;
      }
      if (!close()) {
        truncated = true;
        break outer;
      }
      current = { kind: unit.kind, from: unit.number, to: unit.number, text: piece };
    }
  }
  if (!close()) truncated = true;
  return { passages, truncated };
}

/** Si la cita está tal cual en el pasaje, sin importar mayúsculas, acentos ni espacios */
export function isQuoteInPassage(quote: string, passage: string): boolean {
  return clean(quote).length >= MIN_MANUAL_QUOTE_CHARS && containsQuote(passage, quote);
}

/** La frase que el alumno seleccionó, si es parte del pasaje. Si no, null */
export function quoteFromSelection(selection: string, passage: string): string | null {
  const quote = clean(selection);
  return isQuoteInPassage(quote, passage) ? quote : null;
}

/** El texto que viaja a la IA. Solo los pasajes elegidos, en el orden del archivo y con el tope de pasajes */
export function aiTextOf(
  passages: readonly Passage[],
  chosen: ReadonlySet<string>,
  limits: PassageLimits = PASSAGE_LIMITS,
): { text: string; used: number; cut: boolean } {
  const picked = passages.filter((passage) => chosen.has(passage.id));
  const used = picked.slice(0, limits.maxAiPassages);
  return {
    text: used.map((passage) => passage.text).join('\n\n'),
    used: used.length,
    cut: picked.length > used.length,
  };
}
