// Modelo del catálogo de cursos nuevo (lámina 18). Funciones puras, sin React ni red. Aquí un curso es la materia
// completa, una unidad es un bloque y una clase es una clase. Arma las tarjetas por materia con sus conteos y sus
// precios, busca por título de materia, de unidad o de clase, y ordena. Ningún precio se escribe aquí, todos salen
// del catálogo con el mismo cálculo de la portada (subjectPrices)
import type { StoreBlock, StoreCatalog, StoreSubject } from '@/data/catalog/storeCatalog';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { normalizeText, type CourseSort } from '@/features/catalog/model';
import { subjectPrices } from '@/features/landing/landingData';

export type CoursePrices = ReturnType<typeof subjectPrices>;

/** A qué cuelga un cuestionario publicado. Uno solo de los tres trae valor */
export interface QuizScope {
  lessonId: string | null;
  blockId: string | null;
  subjectId: string | null;
}

export interface CatalogCourse {
  subject: StoreSubject;
  /** Lugar en el catálogo, que es el orden de Recomendados */
  rank: number;
  units: number;
  lessons: number;
  /** Cuestionarios publicados del curso. null si no se pudo saber, y entonces la tarjeta no lo dice */
  quizzes: number | null;
  prices: CoursePrices;
}

/**
 * Cuántos cuestionarios publicados tiene cada materia, contando los de la materia, los de sus unidades y los de sus
 * clases. Lo que cuelga de algo que no está en el catálogo no se cuenta. Toda materia del catálogo sale, aunque sea con 0
 */
export function countQuizzesBySubject(
  catalog: StoreCatalog,
  scopes: readonly QuizScope[],
): Map<string, number> {
  const counts = new Map<string, number>();
  const subjectOf = new Map<string, string>();
  for (const subject of catalog.subjects) {
    counts.set(subject.id, 0);
    subjectOf.set(subject.id, subject.id);
    for (const block of subject.blocks) {
      subjectOf.set(block.id, subject.id);
      for (const lesson of block.lessons) subjectOf.set(lesson.id, subject.id);
    }
  }
  for (const scope of scopes) {
    const owner = subjectOf.get(scope.lessonId ?? scope.blockId ?? scope.subjectId ?? '');
    if (owner !== undefined) counts.set(owner, (counts.get(owner) ?? 0) + 1);
  }
  return counts;
}

/** Los cursos del catálogo en orden de recomendados. Una materia sin unidades publicadas todavía no es un curso */
export function listCatalogCourses(
  catalog: StoreCatalog,
  quizScopes: readonly QuizScope[] | null = null,
): CatalogCourse[] {
  const quizzes = quizScopes === null ? null : countQuizzesBySubject(catalog, quizScopes);
  return catalog.subjects
    .filter((subject) => subject.blocks.length > 0)
    .map((subject, rank) => {
      const prices = subjectPrices(subject);
      return {
        subject,
        rank,
        units: subject.blocks.length,
        lessons: prices.lessons,
        quizzes: quizzes === null ? null : (quizzes.get(subject.id) ?? 0),
        prices,
      };
    });
}

const wordsOf = (query: string): string[] => normalizeText(query).split(/\s+/).filter(Boolean);

const unitText = (unit: StoreBlock): string =>
  [unit.title, ...unit.lessons.map((lesson) => lesson.title)].join(' ');

/** Cada palabra de la búsqueda está en el título de la materia, de alguna unidad o de alguna clase */
export function courseMatches(course: CatalogCourse, query: string): boolean {
  const words = wordsOf(query);
  if (words.length === 0) return true;
  const haystack = normalizeText(
    [course.subject.title, ...course.subject.blocks.map(unitText)].join(' '),
  );
  return words.every((word) => haystack.includes(word));
}

export function filterCatalogCourses(
  courses: readonly CatalogCourse[],
  query: string,
): CatalogCourse[] {
  return courses.filter((course) => courseMatches(course, query));
}

/** Un curso próximo solo se busca por su título, que es lo único suyo que se ve */
export function filterUpcoming(
  upcoming: readonly UpcomingCourse[],
  query: string,
): UpcomingCourse[] {
  const words = wordsOf(query);
  return upcoming.filter((course) => {
    const haystack = normalizeText(course.title);
    return words.every((word) => haystack.includes(word));
  });
}

/**
 * El precio con el que se ordena un curso. El del curso completo, y si no se vende completo, el menor de sus
 * unidades y luego el menor de sus clases. Sin nada a la venta va al final
 */
export function sortPrice(course: CatalogCourse): number {
  const { full, block, lesson } = course.prices;
  return full?.priceMxn ?? block?.priceMxn ?? lesson?.priceMxn ?? Number.POSITIVE_INFINITY;
}

export function sortCatalogCourses(
  courses: readonly CatalogCourse[],
  sort: CourseSort,
): CatalogCourse[] {
  const copy = [...courses];
  if (sort === 'name') {
    return copy.sort(
      (a, b) => a.subject.title.localeCompare(b.subject.title, 'es') || a.rank - b.rank,
    );
  }
  if (sort === 'priceAsc') {
    return copy.sort((a, b) => {
      const pa = sortPrice(a);
      const pb = sortPrice(b);
      if (pa === pb) return a.rank - b.rank;
      return pa < pb ? -1 : 1;
    });
  }
  return copy.sort((a, b) => a.rank - b.rank);
}

/** Id del nodo del árbol que guarda las unidades de un curso, y del que guarda las clases de una unidad */
export const unitsNodeId = (subjectId: string) => `units:${subjectId}`;
export const lessonsNodeId = (unitId: string) => `lessons:${unitId}`;

/**
 * Las ramas del árbol que nacen abiertas. Sin búsqueda, las unidades del primer curso, para que se vea de qué está
 * hecho. Con búsqueda, las ramas donde está lo que se buscó, las unidades de un curso si alguna unidad o clase
 * suya trae una palabra, y las clases de una unidad si alguna clase suya la trae
 */
export function defaultOpenNodes(courses: readonly CatalogCourse[], query: string): Set<string> {
  const open = new Set<string>();
  const words = wordsOf(query);
  if (words.length === 0) {
    const [first] = courses;
    if (first) open.add(unitsNodeId(first.subject.id));
    return open;
  }
  const has = (value: string) => {
    const haystack = normalizeText(value);
    return words.some((word) => haystack.includes(word));
  };
  for (const course of courses) {
    for (const unit of course.subject.blocks) {
      const inLessons = unit.lessons.some((lesson) => has(lesson.title));
      if (inLessons) open.add(lessonsNodeId(unit.id));
      if (inLessons || has(unit.title)) open.add(unitsNodeId(course.subject.id));
    }
  }
  return open;
}
