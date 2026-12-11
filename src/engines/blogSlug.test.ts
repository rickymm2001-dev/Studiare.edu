import { describe, expect, it } from 'vitest';
import { BLOG_SLUG_MAX, isValidBlogSlug, suggestBlogSlug } from './blogSlug';

describe('suggestBlogSlug', () => {
  it('quita acentos y eñes, pasa a minúsculas y une con guiones', () => {
    expect(suggestBlogSlug('  Entrada de PRUEBA: ¿Qué año es? ')).toBe(
      'entrada-de-prueba-que-ano-es',
    );
    expect(suggestBlogSlug('Pingüino y niño')).toBe('pinguino-y-nino');
  });

  it('no deja guiones al inicio, al final ni dobles', () => {
    expect(suggestBlogSlug('--- Hola --- mundo ---')).toBe('hola-mundo');
  });

  it('corta en un guion cuando pasa del máximo', () => {
    const slug = suggestBlogSlug(Array.from({ length: 30 }, () => 'palabra').join(' '));
    expect(slug.length).toBeLessThanOrEqual(BLOG_SLUG_MAX);
    expect(slug.endsWith('-')).toBe(false);
    expect(isValidBlogSlug(slug)).toBe(true);
  });

  it('un título sin letras da vacío', () => {
    expect(suggestBlogSlug('¿¡?!')).toBe('');
  });

  it('lo que sugiere es válido si tiene el largo mínimo', () => {
    expect(isValidBlogSlug(suggestBlogSlug('Título de relleno'))).toBe(true);
  });
});

describe('isValidBlogSlug', () => {
  it('acepta la forma de la base y rechaza lo demás', () => {
    expect(isValidBlogSlug('entrada-1')).toBe(true);
    for (const bad of ['ab', 'Mayus', '-a-b', 'a-b-', 'a--b', 'a_b', 'a b', 'a/b', 'ñandú', '']) {
      expect(isValidBlogSlug(bad)).toBe(false);
    }
    expect(isValidBlogSlug('a'.repeat(81))).toBe(false);
  });
});
