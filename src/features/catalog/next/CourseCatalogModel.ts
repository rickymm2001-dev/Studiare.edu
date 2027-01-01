// Modelo del catálogo de cursos nuevo (lámina 18). Funciones puras, sin React ni red. Aquí un curso es la materia
// completa, una unidad es un bloque y una clase es una clase. Arma las tarjetas por materia con sus conteos y sus
// precios, en el orden del catálogo. Ningún precio se escribe aquí, todos salen
// del catálogo con el mismo cálculo de la portada (subjectPrices)
import { coveringAccess } from '@/data/catalog/coverage';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { StoreCatalog, StoreSubject } from '@/data/catalog/storeCatalog';
import { subjectPrices } from '@/features/landing/landingData';
import { catalogPath } from '@/features/store/paths';

export type CoursePrices = ReturnType<typeof subjectPrices>;

/** A qué cuelga un cuestionario publicado. Uno solo de los tres trae valor */
export interface QuizScope {
  lessonId: string | null;
  blockId: string | null;
  subjectId: string | null;
}

export interface CatalogCourse {
  subject: StoreSubject;
  /** Lugar en el catálogo, que es el orden de la lista */
  rank: number;
  units: number;
  lessons: number;
  /** Cuestionarios publicados del curso. null si no se pudo saber, y entonces la ficha no lo dice */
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

/** La dirección de un curso próximo dentro de la tienda. Su página propia, /proximamente/:slug, sigue viva */
export const UPCOMING_PARAM = 'proximo';
export const upcomingPath = (slug: string): string =>
  `${catalogPath}?${UPCOMING_PARAM}=${encodeURIComponent(slug)}`;

/** Lo que el alumno ya tiene de un curso. El curso completo o cuántas de sus unidades */
export interface CourseHolding {
  course: boolean;
  units: number;
}

export function courseHoldings(
  courses: readonly CatalogCourse[],
  access: readonly AccessEntry[],
  now: Date,
): Map<string, CourseHolding> {
  return new Map(
    courses.map(({ subject }) => [
      subject.id,
      {
        course: coveringAccess(access, { subjectId: subject.id }, now) !== null,
        units: subject.blocks.filter(
          (block) =>
            coveringAccess(access, { subjectId: subject.id, blockId: block.id }, now) !== null,
        ).length,
      },
    ]),
  );
}
