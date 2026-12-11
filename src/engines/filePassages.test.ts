import { describe, expect, it } from 'vitest';
import {
  aiTextOf,
  buildPassages,
  isQuoteInPassage,
  PASSAGE_LIMITS,
  paragraphsOfText,
  quoteFromSelection,
  splitLong,
  unitsFromNumbered,
  unitsFromParagraphs,
  unitsFromText,
} from './filePassages';

const SMALL = { ...PASSAGE_LIMITS, maxPassageChars: 60, minPassageChars: 30 };

describe('párrafos y unidades', () => {
  it('parte por renglones en blanco, junta los renglones y quita la marca de orden de bytes', () => {
    expect(paragraphsOfText('\uFEFFUno\ncon dos renglones\n\n\n  Dos  \r\n\r\nTres')).toEqual([
      'Uno con dos renglones',
      'Dos',
      'Tres',
    ]);
    expect(unitsFromText('A\n\nB').map((unit) => [unit.kind, unit.number])).toEqual([
      ['paragraph', 1],
      ['paragraph', 2],
    ]);
  });

  it('numera los párrafos de un documento sin contar los vacíos', () => {
    expect(unitsFromParagraphs(['Uno', '  ', 'Dos']).map((unit) => unit.number)).toEqual([1, 2]);
  });

  it('cada párrafo de una página lleva el número de su página', () => {
    const units = unitsFromNumbered('page', [
      { number: 1, paragraphs: ['A', 'B'] },
      { number: 3, paragraphs: ['C'] },
    ]);
    expect(units.map((unit) => `${unit.kind}${unit.number}${unit.text}`)).toEqual([
      'page1A',
      'page1B',
      'page3C',
    ]);
  });
});

describe('partir un párrafo largo', () => {
  it('parte por oraciones sin pasar del largo', () => {
    const text = 'Primera oración corta. Segunda oración también corta. Tercera oración final.';
    const pieces = splitLong(text, 40);
    expect(pieces.every((piece) => piece.length <= 40)).toBe(true);
    expect(pieces.join(' ')).toBe(text);
  });

  it('una oración sin puntos se corta en un espacio', () => {
    const text = 'palabra '.repeat(20).trim();
    const pieces = splitLong(text, 30);
    expect(pieces.every((piece) => piece.length <= 30)).toBe(true);
    expect(pieces.join(' ')).toBe(text);
  });
});

describe('pasajes', () => {
  it('junta los párrafos de la misma página y no mezcla páginas', () => {
    const { passages, truncated } = buildPassages(
      unitsFromNumbered('page', [
        { number: 1, paragraphs: ['Uno corto.', 'Dos corto.'] },
        { number: 2, paragraphs: ['Tres corto.'] },
      ]),
      SMALL,
    );
    expect(truncated).toBe(false);
    expect(passages).toEqual([
      { id: 'pasaje-1', kind: 'page', from: 1, to: 1, text: 'Uno corto.\n\nDos corto.' },
      { id: 'pasaje-2', kind: 'page', from: 2, to: 2, text: 'Tres corto.' },
    ]);
  });

  it('junta párrafos sueltos hasta el largo mínimo y dice desde cuál hasta cuál', () => {
    const { passages } = buildPassages(
      unitsFromText('Uno.\n\nDos.\n\nTres párrafo un poco más largo que los demás.\n\nCuatro.'),
      SMALL,
    );
    expect(passages.map((passage) => [passage.from, passage.to])).toEqual([
      [1, 3],
      [4, 4],
    ]);
  });

  it('respeta el tope de pasajes y el de texto, y lo dice', () => {
    const many = unitsFromNumbered(
      'slide',
      Array.from({ length: 5 }, (_unused, index) => ({
        number: index + 1,
        paragraphs: ['Texto.'],
      })),
    );
    const capped = buildPassages(many, { ...SMALL, maxPassages: 2 });
    expect(capped.passages).toHaveLength(2);
    expect(capped.truncated).toBe(true);
    const short = buildPassages(many, { ...SMALL, maxTotalChars: 13 });
    expect(short.passages).toHaveLength(2);
    expect(short.truncated).toBe(true);
  });

  it('sin texto no hay pasajes', () => {
    expect(buildPassages([], SMALL)).toEqual({ passages: [], truncated: false });
  });
});

describe('citas literales', () => {
  const passage = 'La hexocinasa fosforila la glucosa.\n\nUsa ATP como donador de fosfato.';

  it('acepta una frase del pasaje aunque cambien mayúsculas, acentos y espacios', () => {
    expect(isQuoteInPassage('la HEXOCINASA   fosforila', passage)).toBe(true);
    expect(isQuoteInPassage('glucosa. Usa ATP', passage)).toBe(true);
    expect(isQuoteInPassage('La glucocinasa fosforila', passage)).toBe(false);
    expect(isQuoteInPassage('La', passage)).toBe(false);
  });

  it('la selección del alumno solo sirve si sale del pasaje', () => {
    expect(quoteFromSelection('  Usa ATP\n como donador ', passage)).toBe('Usa ATP como donador');
    expect(quoteFromSelection('otra cosa', passage)).toBeNull();
    expect(quoteFromSelection('', passage)).toBeNull();
  });
});

describe('texto para la IA', () => {
  const passages = buildPassages(unitsFromText('Uno.\n\nDos.\n\nTres.'), {
    ...SMALL,
    minPassageChars: 1,
  }).passages;

  it('solo lleva los pasajes elegidos, en el orden del archivo', () => {
    expect(aiTextOf(passages, new Set(['pasaje-3', 'pasaje-1']))).toEqual({
      text: 'Uno.\n\nTres.',
      used: 2,
      cut: false,
    });
  });

  it('respeta el tope de pasajes por propuesta', () => {
    const result = aiTextOf(passages, new Set(['pasaje-1', 'pasaje-2', 'pasaje-3']), {
      ...SMALL,
      maxAiPassages: 2,
    });
    expect(result).toEqual({ text: 'Uno.\n\nDos.', used: 2, cut: true });
  });
});
