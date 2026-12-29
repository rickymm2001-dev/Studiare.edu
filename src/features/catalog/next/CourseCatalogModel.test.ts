// Modelo del catálogo de cursos nuevo. Un curso es la materia completa. Los precios son valores de prueba que no son
// de ningún producto real
import { describe, expect, it } from 'vitest';
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import { CATALOG, IDS, TEST_PRICES } from '@/features/store/testFixtures';
import { OTHER, TWO_SUBJECTS } from '../testCatalog';
import { countQuizzesBySubject, listCatalogCourses, type QuizScope } from './CourseCatalogModel';

const scope = (patch: Partial<QuizScope>): QuizScope => ({
  lessonId: null,
  blockId: null,
  subjectId: null,
  ...patch,
});
const titles = (courses: readonly { subject: StoreSubject }[]) =>
  courses.map((course) => course.subject.title);
const [first] = CATALOG.subjects;
if (!first) throw new Error('fixture sin materias');

describe('listCatalogCourses', () => {
  it('da un curso por materia, con sus unidades, sus clases y sus precios del catálogo', () => {
    const courses = listCatalogCourses(TWO_SUBJECTS);
    expect(titles(courses)).toEqual(['Materia de prueba', 'Anatomía de prueba']);
    expect(courses[0]).toMatchObject({ rank: 0, units: 2, lessons: 3, quizzes: null });
    expect(courses[1]).toMatchObject({ rank: 1, units: 1, lessons: 1, quizzes: null });
    expect(courses[0]?.prices.full?.priceMxn).toBe(TEST_PRICES.subject);
    expect(courses[0]?.prices.lesson).toEqual({ priceMxn: TEST_PRICES.lesson, from: false });
    expect(courses[1]?.prices.lesson).toBeNull();
  });

  it('una materia sin unidades publicadas todavía no es un curso', () => {
    const empty: StoreSubject = { ...first, id: 'vacia', slug: 'vacia', blocks: [] };
    expect(titles(listCatalogCourses({ subjects: [empty, ...TWO_SUBJECTS.subjects] }))).toEqual([
      'Materia de prueba',
      'Anatomía de prueba',
    ]);
  });

  it('cuenta las evaluaciones de la materia, de sus unidades y de sus clases, y solo las del catálogo', () => {
    const scopes = [
      scope({ subjectId: IDS.subject }),
      scope({ blockId: IDS.block2 }),
      scope({ lessonId: IDS.lesson3 }),
      scope({ lessonId: OTHER.lesson }),
      scope({ blockId: '99999999-9999-4999-8999-999999999999' }),
      scope({}),
    ];
    const counts = countQuizzesBySubject(TWO_SUBJECTS, scopes);
    expect(counts.get(IDS.subject)).toBe(3);
    expect(counts.get(OTHER.subject)).toBe(1);
    const courses = listCatalogCourses(TWO_SUBJECTS, scopes);
    expect(courses.map((course) => course.quizzes)).toEqual([3, 1]);
    // Con la lista leída y vacía es cero, que no es lo mismo que no saber
    expect(listCatalogCourses(TWO_SUBJECTS, []).map((course) => course.quizzes)).toEqual([0, 0]);
  });
});
