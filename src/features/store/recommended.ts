// Los cursos que se le recomiendan al alumno en Mis cursos. Salieron de Inicio a pedido de Ricardo (28 de diciembre de
// 2026). Usan el modelo y el orden del catálogo, y solo ofrecen lo que se vende y no tiene
import { coveringAccess } from '@/data/catalog/coverage';
import type { AccessEntry, MySubject } from '@/data/catalog/myCourses';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import { listCourses, type Course } from '@/features/catalog/model';

/** Cuántos se muestran. Van de dos en dos en computadora */
export const RECOMMENDED_LIMIT = 4;

/**
 * Los cursos del catálogo que el alumno no tiene. Primero los de las materias que ya estudia, y dentro de cada grupo
 * el orden del catálogo. Solo entran los que se venden y tienen clases
 */
export function recommendedCourses(
  catalog: StoreCatalog,
  subjects: readonly MySubject[],
  access: readonly AccessEntry[],
  now: Date,
  limit = RECOMMENDED_LIMIT,
): Course[] {
  const studying = new Set(subjects.map((subject) => subject.id));
  const mine = new Set(subjects.flatMap((subject) => subject.blocks.map((block) => block.id)));
  const candidates = listCourses(catalog).filter(
    (course) =>
      course.block.offer !== null &&
      course.block.lessons.length > 0 &&
      !mine.has(course.block.id) &&
      coveringAccess(access, { subjectId: course.subject.id, blockId: course.block.id }, now) ===
        null,
  );
  const familiar = candidates.filter((course) => studying.has(course.subject.id));
  const others = candidates.filter((course) => !studying.has(course.subject.id));
  return [...familiar, ...others].slice(0, limit);
}
