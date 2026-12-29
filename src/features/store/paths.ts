// Direcciones del catálogo de cursos y de Mis cursos, armadas con las plantillas del carril de contenido. Es el único
// lugar que arma enlaces al catálogo. La materia ya no tiene página propia, es un filtro del catálogo (?materia=)
import { contentLaneText } from '@/i18n/lanes/content';

const { paths } = contentLaneText;

export const storePath = paths.store;
export const catalogPath = paths.store;
export const myCoursesPath = paths.myCourses;
/** El catálogo con una materia elegida */
export const subjectPath = (subjectSlug: string) =>
  `${paths.store}?materia=${encodeURIComponent(subjectSlug)}`;
/** La ficha de un curso, que es un bloque. Con tab abre esa pestaña */
export const blockPath = (subjectSlug: string, blockSlug: string, tab?: string) => {
  const base = paths.block
    .replace(':subjectSlug', encodeURIComponent(subjectSlug))
    .replace(':blockSlug', encodeURIComponent(blockSlug));
  return tab ? `${base}?tab=${encodeURIComponent(tab)}` : base;
};
export const lessonPath = (lessonId: string) =>
  paths.lesson.replace(':lessonId', encodeURIComponent(lessonId));
/**
 * Lo que un enlace deja en el estado de la navegación para que la ficha abra la unidad de ?unidad=. Sin él esa unidad se
 * acerca a la vista cerrada, como las demás
 */
export const OPEN_UNIT_STATE = { openUnit: true } as const;
export const asksOpenUnit = (state: unknown): boolean =>
  typeof state === 'object' &&
  state !== null &&
  (state as { openUnit?: unknown }).openUnit === true;
/** La ficha nueva de un curso, que es la materia completa con sus unidades y clases. Con unitSlug va a esa unidad */
export const coursePath = (subjectSlug: string, unitSlug?: string) => {
  const base = paths.subject.replace(':subjectSlug', encodeURIComponent(subjectSlug));
  return unitSlug ? `${base}?unidad=${encodeURIComponent(unitSlug)}` : base;
};
