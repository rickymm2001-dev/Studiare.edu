import { describe, expect, it } from 'vitest';
import {
  filterCourses,
  listCourses,
  normalizeText,
  shortText,
  sortCourses,
  subjectCounts,
} from './model';
import { TWO_SUBJECTS } from './testCatalog';

describe('modelo del catálogo', () => {
  const courses = listCourses(TWO_SUBJECTS);

  it('aplana las materias en cursos en orden de recomendados, con un color por materia', () => {
    expect(courses.map((c) => c.block.slug)).toEqual(['bloque-uno', 'bloque-dos', 'alfa']);
    expect(courses[0]?.tone).toBe(courses[1]?.tone);
    expect(courses[2]?.tone).not.toBe(courses[0]?.tone);
  });

  it('normaliza acentos y mayúsculas, y busca en título, descripción y materia', () => {
    expect(normalizeText(' ÁNATOMÍA ')).toBe('anatomia');
    expect(filterCourses(courses, { subjectSlug: null, query: 'anatomia' })).toHaveLength(1);
    expect(filterCourses(courses, { subjectSlug: null, query: 'primer bloque' })).toHaveLength(1);
    expect(filterCourses(courses, { subjectSlug: 'otra-materia', query: '' })).toHaveLength(1);
    expect(filterCourses(courses, { subjectSlug: 'otra-materia', query: 'uno' })).toHaveLength(0);
  });

  it('cuenta por materia con la búsqueda aplicada', () => {
    expect([...subjectCounts(courses, '').values()]).toEqual([2, 1]);
    expect([...subjectCounts(courses, 'corazon').values()]).toEqual([1]);
  });

  it('ordena sin mutar la lista y con lo que no se vende al final', () => {
    const before = courses.map((c) => c.block.slug);
    expect(sortCourses(courses, 'priceAsc').map((c) => c.block.slug)).toEqual([
      'alfa',
      'bloque-uno',
      'bloque-dos',
    ]);
    expect(courses.map((c) => c.block.slug)).toEqual(before);
  });

  it('recorta sin partir palabras', () => {
    expect(shortText('una frase corta')).toBe('una frase corta');
    const cut = shortText('palabra '.repeat(40), 30);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(31);
  });
});
