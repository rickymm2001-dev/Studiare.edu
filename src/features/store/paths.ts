// Direcciones de la tienda y de Mis cursos, armadas con las plantillas del carril de contenido
import { contentLaneText } from '@/i18n/lanes/content';

const { paths } = contentLaneText;

export const storePath = paths.store;
export const myCoursesPath = paths.myCourses;
export const subjectPath = (subjectSlug: string) =>
  paths.subject.replace(':subjectSlug', encodeURIComponent(subjectSlug));
export const blockPath = (subjectSlug: string, blockSlug: string) =>
  paths.block
    .replace(':subjectSlug', encodeURIComponent(subjectSlug))
    .replace(':blockSlug', encodeURIComponent(blockSlug));
export const lessonPath = (lessonId: string) =>
  paths.lesson.replace(':lessonId', encodeURIComponent(lessonId));
