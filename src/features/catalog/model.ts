// Modelo del catálogo de cursos. Funciones puras, sin React ni red. Para el alumno cada bloque es un curso y la
// materia es su categoría. Aquí se aplanan las materias en cursos, se filtran por materia y búsqueda y se ordenan
import type { StoreBlock, StoreCatalog, StoreSubject } from '@/data/catalog/storeCatalog';
import type { BranchTone } from '@/ui/branches';

export interface Course {
  subject: StoreSubject;
  block: StoreBlock;
  /** Lugar en el catálogo, materia y luego bloque, que es el orden de Recomendados */
  rank: number;
  tone: BranchTone;
}

export type CourseSort = 'recommended' | 'priceAsc' | 'name';
export const COURSE_SORTS: readonly CourseSort[] = ['recommended', 'priceAsc', 'name'];

/** Colores de las materias, en orden y en vuelta, para que dos materias vecinas no compartan color */
const SUBJECT_TONES: readonly BranchTone[] = ['mi', 'cir', 'ped', 'gyo', 'fam', 'urg'];

export function subjectTone(catalog: StoreCatalog, subjectId: string): BranchTone {
  const index = catalog.subjects.findIndex((subject) => subject.id === subjectId);
  return SUBJECT_TONES[Math.max(index, 0) % SUBJECT_TONES.length] ?? 'neutral';
}

/** Todos los cursos del catálogo en orden de recomendados */
export function listCourses(catalog: StoreCatalog): Course[] {
  const courses: Course[] = [];
  catalog.subjects.forEach((subject, subjectIndex) => {
    for (const block of subject.blocks) {
      courses.push({
        subject,
        block,
        rank: courses.length,
        tone: SUBJECT_TONES[subjectIndex % SUBJECT_TONES.length] ?? 'neutral',
      });
    }
  });
  return courses;
}

/** Minúsculas y sin acentos, para que Anatomia encuentre Anatomía */
export function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function matchesQuery(course: Course, query: string): boolean {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalizeText(
    `${course.block.title} ${course.block.description} ${course.subject.title}`,
  );
  return words.every((word) => haystack.includes(word));
}

export function filterCourses(
  courses: readonly Course[],
  { subjectSlug, query }: { subjectSlug: string | null; query: string },
): Course[] {
  return courses.filter(
    (course) =>
      (subjectSlug === null || course.subject.slug === subjectSlug) && matchesQuery(course, query),
  );
}

export function sortCourses(courses: readonly Course[], sort: CourseSort): Course[] {
  const copy = [...courses];
  if (sort === 'name') {
    return copy.sort((a, b) => a.block.title.localeCompare(b.block.title, 'es') || a.rank - b.rank);
  }
  if (sort === 'priceAsc') {
    // Lo que no se vende va al final
    const priceOf = (course: Course) => course.block.offer?.priceMxn ?? Number.POSITIVE_INFINITY;
    return copy.sort((a, b) => {
      const pa = priceOf(a);
      const pb = priceOf(b);
      if (pa === pb) return a.rank - b.rank;
      return pa < pb ? -1 : 1;
    });
  }
  return copy.sort((a, b) => a.rank - b.rank);
}

/** Cuántos cursos tiene cada materia, ya con la búsqueda aplicada */
export function subjectCounts(courses: readonly Course[], query: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const course of courses) {
    if (!matchesQuery(course, query)) continue;
    counts.set(course.subject.id, (counts.get(course.subject.id) ?? 0) + 1);
  }
  return counts;
}

export function parseSort(value: string | null): CourseSort {
  return COURSE_SORTS.find((sort) => sort === value) ?? 'recommended';
}

export type CourseTab = 'content' | 'syllabus' | 'instructor' | 'reviews';

/** Recorta un texto a un largo sin partir palabras, con puntos suspensivos si quedó más corto que el original */
export function shortText(value: string, max = 150): string {
  const clean = value.trim().replace(/\s+/g, ' ');
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).replace(/[.,;:\s]+$/, '')}…`;
}

export function parseTab(value: string | null, available: readonly CourseTab[]): CourseTab {
  return available.find((tab) => tab === value) ?? 'content';
}
