// Modelo del catálogo de cursos nuevo. Un curso es la materia completa. Los precios son valores de prueba que no son
// de ningún producto real
import { describe, expect, it } from 'vitest';
import type { StoreCatalog, StoreSubject } from '@/data/catalog/storeCatalog';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { CATALOG, IDS, TEST_PRICES } from '@/features/store/testFixtures';
import { OTHER, OTHER_PRICES, TWO_SUBJECTS } from '../testCatalog';
import {
  countQuizzesBySubject,
  courseMatches,
  defaultOpenNodes,
  filterCatalogCourses,
  filterUpcoming,
  lessonsNodeId,
  listCatalogCourses,
  sortCatalogCourses,
  sortPrice,
  unitsNodeId,
  type QuizScope,
} from './CourseCatalogModel';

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

describe('búsqueda', () => {
  const courses = listCatalogCourses(TWO_SUBJECTS);
  it('encuentra por título de materia, de unidad o de clase, sin acentos ni mayúsculas', () => {
    expect(titles(filterCatalogCourses(courses, 'ANATOMIA'))).toEqual(['Anatomía de prueba']);
    expect(titles(filterCatalogCourses(courses, 'corazon'))).toEqual(['Anatomía de prueba']);
    expect(titles(filterCatalogCourses(courses, 'clase tres'))).toEqual(['Materia de prueba']);
    expect(titles(filterCatalogCourses(courses, 'prueba'))).toHaveLength(2);
    expect(filterCatalogCourses(courses, 'zzz')).toEqual([]);
    expect(filterCatalogCourses(courses, '   ')).toHaveLength(2);
  });

  it('las palabras pueden estar repartidas entre la materia y sus clases', () => {
    const [course] = courses;
    if (!course) throw new Error('sin cursos');
    expect(courseMatches(course, 'materia tres')).toBe(true);
    expect(courseMatches(course, 'materia alfa')).toBe(false);
  });

  it('un curso próximo se busca por su título', () => {
    const upcoming: UpcomingCourse[] = [
      {
        slug: 'proximo',
        title: 'Investigación de prueba',
        blurb: 'Texto con corazón',
        discountPct: 0,
        discountDays: 0,
        terms: '',
      },
    ];
    expect(filterUpcoming(upcoming, '')).toHaveLength(1);
    expect(filterUpcoming(upcoming, 'investigacion')).toHaveLength(1);
    expect(filterUpcoming(upcoming, 'corazon')).toEqual([]);
  });
});

describe('orden', () => {
  const courses = listCatalogCourses(TWO_SUBJECTS);
  it('recomendados sigue el catálogo, precio va de menor a mayor y nombre por título de materia', () => {
    expect(OTHER_PRICES.subject).toBeLessThan(TEST_PRICES.subject);
    expect(titles(sortCatalogCourses(courses, 'priceAsc'))).toEqual([
      'Anatomía de prueba',
      'Materia de prueba',
    ]);
    expect(titles(sortCatalogCourses(courses, 'name'))).toEqual([
      'Anatomía de prueba',
      'Materia de prueba',
    ]);
    expect(titles(sortCatalogCourses([...courses].reverse(), 'recommended'))).toEqual([
      'Materia de prueba',
      'Anatomía de prueba',
    ]);
  });

  it('se ordena con el curso completo, luego con la unidad más barata y luego con la clase, y sin venta va al final', () => {
    const blocks = first.blocks.map((block) => ({ ...block, offer: null }));
    const onlyLessons: StoreSubject = { ...first, id: 'solo-clases', offer: null, blocks };
    const nothing: StoreSubject = {
      ...first,
      id: 'sin-venta',
      title: 'Sin venta',
      offer: null,
      blocks: blocks.map((block) => ({
        ...block,
        lessons: block.lessons.map((lesson) => ({ ...lesson, offer: null })),
      })),
    };
    const catalog: StoreCatalog = {
      subjects: [nothing, first, { ...first, id: 'solo-unidades', offer: null }, onlyLessons],
    };
    const listed = listCatalogCourses(catalog);
    expect(listed.map(sortPrice)).toEqual([
      Number.POSITIVE_INFINITY,
      TEST_PRICES.subject,
      TEST_PRICES.block,
      TEST_PRICES.lesson,
    ]);
    expect(sortCatalogCourses(listed, 'priceAsc').map((course) => course.subject.id)).toEqual([
      'solo-clases',
      'solo-unidades',
      first.id,
      'sin-venta',
    ]);
  });
});

describe('ramas que nacen abiertas', () => {
  const courses = listCatalogCourses(TWO_SUBJECTS);
  it('sin búsqueda, solo las unidades del primer curso', () => {
    expect([...defaultOpenNodes(courses, '')]).toEqual([unitsNodeId(IDS.subject)]);
    expect([...defaultOpenNodes([], '')]).toEqual([]);
  });

  it('con búsqueda, las ramas donde está lo buscado', () => {
    // La palabra está en una clase. Se abren las unidades del curso y las clases de esa unidad
    expect([...defaultOpenNodes(courses, 'tres')].sort()).toEqual(
      [lessonsNodeId(IDS.block1), unitsNodeId(IDS.subject)].sort(),
    );
    // La palabra está en el título de una unidad. Se abren las unidades y no sus clases
    expect([...defaultOpenNodes(courses, 'corazón')]).toEqual([unitsNodeId(OTHER.subject)]);
    // La palabra solo está en el título de la materia. No se abre nada
    expect([...defaultOpenNodes(courses, 'anatomía')]).toEqual([]);
  });
});
