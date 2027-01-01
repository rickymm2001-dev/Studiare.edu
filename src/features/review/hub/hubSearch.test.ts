// La búsqueda en la dirección y las palabras que se resaltan
import { describe, expect, it } from 'vitest';
import { highlightParts, searchTerms } from './highlight';
import { paramsWithSearch, searchFromParams, searchKey } from './hubSearch';

const read = (query: string) => searchFromParams(new URLSearchParams(query));

describe('la búsqueda en la dirección', () => {
  it('abre con ?buscar y también con los enlaces que ya usaba Buscar tarjetas', () => {
    expect(read('').open).toBe(false);
    expect(read('ajustes=1').open).toBe(false);
    expect(read('buscar=1&q=krebs')).toMatchObject({ open: true, view: { text: 'krebs' } });
    expect(read('estado=sanguijuelas&mazo=m1')).toMatchObject({
      open: true,
      view: { leech: true, deckId: 'm1' },
    });
  });

  it('va y vuelve sin tocar los demás parámetros', () => {
    const search = read('q=krebs&estado=suspendidas&mazo=m1');
    const next = paramsWithSearch(new URLSearchParams('ajustes=1'), search);
    expect(next.get('ajustes')).toBe('1');
    expect(searchKey(next)).toBe(
      searchKey(new URLSearchParams('q=krebs&estado=suspendidas&mazo=m1')),
    );
    expect(paramsWithSearch(next, { ...search, open: false }).toString()).toBe('ajustes=1');
  });

  it('varios estados a la vez no caben en la dirección y no se escribe uno a medias', () => {
    const search = read('estado=suspendidas');
    const both = { open: true, view: { ...search.view, leech: true } };
    expect(paramsWithSearch(new URLSearchParams(), both).has('estado')).toBe(false);
  });
});

describe('resaltar lo que se buscó', () => {
  it('no toma los campos, lo negado ni las letras sueltas', () => {
    expect(searchTerms('Glucólisis -krebs mazo:bio "ciclo de" a')).toEqual([
      'glucolisis',
      'ciclo de',
    ]);
  });

  it('encuentra sin acentos ni mayúsculas y conserva el texto', () => {
    expect(highlightParts('La Glucólisis ocurre', ['glucolisis'])).toEqual([
      { text: 'La ', match: false },
      { text: 'Glucólisis', match: true },
      { text: ' ocurre', match: false },
    ]);
  });

  it('una palabra de dos letras no se resalta adentro de otra', () => {
    expect(highlightParts('corresponde de sobra', ['de'])).toEqual([
      { text: 'corresponde ', match: false },
      { text: 'de', match: true },
      { text: ' sobra', match: false },
    ]);
  });

  it('sin nada que resaltar devuelve el texto entero', () => {
    expect(highlightParts('Krebs', [])).toEqual([{ text: 'Krebs', match: false }]);
  });
});
