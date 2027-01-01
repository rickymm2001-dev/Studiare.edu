// Los filtros, la búsqueda y lo que le falta a cada curso de Mis cursos. Datos inventados
import { BookOpen, Brain, HeartPulse } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import type { ContentStatus } from '@/data/instructor/schemas';
import {
  asksCourseForm,
  courseFilters,
  courseIssues,
  courseLook,
  firstToFill,
  openCourseForm,
  searchCourses,
} from './courseList';
import type { HomeCourse } from './home/homeData';

const FULL = { total: 2, published: 2, noMaterial: 0, drafts: 0, waiting: 0 };
const course = (
  title: string,
  status: ContentStatus = 'published',
  more: Partial<HomeCourse> = {},
): HomeCourse => ({
  id: title,
  slug: title,
  title,
  status,
  lessons: FULL,
  noPrice: false,
  ...more,
});

describe('courseFilters', () => {
  it('cuenta cada estado, y En espera solo sale si hay alguno', () => {
    expect(courseFilters([course('a'), course('b', 'draft'), course('c', 'hidden')])).toEqual([
      { id: 'all', count: 3 },
      { id: 'published', count: 1 },
      { id: 'draft', count: 1 },
      { id: 'hidden', count: 1 },
    ]);
    expect(courseFilters([course('a', 'pending')])).toContainEqual({ id: 'pending', count: 1 });
  });
});

describe('searchCourses', () => {
  const courses = [course('Fisiología'), course('Biología', 'draft'), course('Anatomía')];
  const titles = (...args: [Parameters<typeof searchCourses>[1], string]) =>
    searchCourses(courses, ...args).map(({ title }) => title);

  it('busca sin acentos ni mayúsculas dentro del filtro elegido', () => {
    expect(titles('all', ' FISIOLOGIA ')).toEqual(['Fisiología']);
    expect(titles('all', 'ologia')).toEqual(['Fisiología', 'Biología']);
    expect(titles('draft', 'ologia')).toEqual(['Biología']);
    expect(titles('hidden', '')).toEqual([]);
  });
});

describe('courseIssues', () => {
  const kinds = (one: HomeCourse) => courseIssues(one).map(({ kind }) => kind);

  it('dice todo lo que le falta, y a uno completo o escondido nada', () => {
    expect(
      kinds(
        course('a', 'published', {
          noPrice: true,
          lessons: { total: 4, published: 1, noMaterial: 1, drafts: 1, waiting: 1 },
        }),
      ),
    ).toEqual(['material', 'drafts', 'waiting', 'price']);
    expect(kinds(course('a', 'draft', { lessons: { ...FULL, total: 0 } }))).toEqual(['lessons']);
    expect(kinds(course('a', 'draft', { lessons: null }))).toEqual(['unread']);
    expect(kinds(course('a'))).toEqual([]);
    expect(kinds(course('a', 'hidden', { lessons: null }))).toEqual([]);
  });

  it('el botón lleno es del primero con algo que subir', () => {
    const list = [
      course('a', 'published', { lessons: { ...FULL, drafts: 1 } }),
      course('b', 'published', { lessons: { ...FULL, noMaterial: 1 } }),
      course('c', 'draft', { lessons: { ...FULL, total: 0 } }),
    ];
    const details = new Map(list.map((one) => [one.id, one]));
    expect(firstToFill(list, details)).toBe('b');
    expect(firstToFill(list, new Map())).toBeNull();
  });
});

describe('courseLook', () => {
  it('cada materia tiene su icono, y una nueva toma el libro', () => {
    expect(courseLook('anatomia-i').icon).toBe(HeartPulse);
    expect(courseLook('anatomia-ii').icon).toBe(Brain);
    expect(courseLook('otra-cosa').icon).toBe(BookOpen);
  });
});

describe('asksCourseForm', () => {
  it('solo con lo que deja Resumen', () => {
    expect(asksCourseForm(openCourseForm)).toBe(true);
    for (const state of [null, undefined, 'x', {}, { from: 'instructor' }]) {
      expect(asksCourseForm(state)).toBe(false);
    }
  });
});
