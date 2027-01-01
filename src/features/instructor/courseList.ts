// La lista de Mis cursos sin su pantalla. El aspecto de cada materia, los filtros con su cuenta, la búsqueda y lo que le
// falta a cada curso, que también usa Por atender en Resumen. Funciones puras, sin React
import {
  Activity,
  BookOpen,
  Brain,
  FlaskConical,
  HeartPulse,
  Microscope,
  SearchCheck,
  type LucideIcon,
} from 'lucide-react';
import type { ContentStatus } from '@/data/instructor/schemas';
import { subjectTone, type SubjectTone } from '@/ui/tones';
import type { HomeCourse } from './home/homeData';

/** Por cómo empieza el slug. Lo más largo va primero, porque anatomia-ii también empieza con anatomia */
const ICONS: readonly (readonly [string, LucideIcon])[] = [
  ['anatomia-ii', Brain],
  ['anatomia-2', Brain],
  ['anatomia', HeartPulse],
  ['bioquimica', FlaskConical],
  ['biologia', Microscope],
  ['fisiologia', Activity],
  ['investigacion', SearchCheck],
];

/** El tono y el icono de una materia, los mismos que en la tienda. Una nueva toma el libro */
export function courseLook(slug: string): { tone: SubjectTone; icon: LucideIcon } {
  return {
    tone: subjectTone(slug),
    icon: ICONS.find(([prefix]) => slug.startsWith(prefix))?.[1] ?? BookOpen,
  };
}

export type CourseFilter = 'all' | ContentStatus;

/** Los filtros con cuántos hay de cada uno. En espera solo sale si hay alguno, porque casi nunca hay */
export function courseFilters(
  courses: readonly { status: ContentStatus }[],
): { id: CourseFilter; count: number }[] {
  const count = (status: ContentStatus) =>
    courses.filter((course) => course.status === status).length;
  const pending = count('pending');
  return [
    { id: 'all', count: courses.length },
    { id: 'published', count: count('published') },
    { id: 'draft', count: count('draft') },
    ...(pending > 0 ? [{ id: 'pending' as const, count: pending }] : []),
    { id: 'hidden', count: count('hidden') },
  ];
}

/** Minúsculas y sin acentos, para que buscar «fisio» o «biologia» encuentre igual */
const plain = (value: string): string =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function searchCourses<T extends { title: string; status: ContentStatus }>(
  courses: readonly T[],
  filter: CourseFilter,
  query: string,
): T[] {
  const wanted = plain(query);
  return courses.filter(
    (course) =>
      (filter === 'all' || course.status === filter) &&
      (wanted === '' || plain(course.title).includes(wanted)),
  );
}

/**
 * Algo que le falta a un curso. lessons, material y drafts los resuelve el instructor. waiting y price esperan al
 * administrador. unread es que sus clases no se pudieron leer
 */
export type CourseIssue =
  | { kind: 'lessons' | 'unread' | 'price' }
  | { kind: 'material' | 'drafts' | 'waiting'; count: number };

/** Lo que le falta, primero lo que más urge. Uno escondido no se vende, así que no pide nada */
export function courseIssues({ status, lessons, noPrice }: HomeCourse): CourseIssue[] {
  if (status === 'hidden') return [];
  const issues: CourseIssue[] = [];
  if (lessons === null) issues.push({ kind: 'unread' });
  else if (lessons.total === 0) issues.push({ kind: 'lessons' });
  else if (lessons.noMaterial > 0) issues.push({ kind: 'material', count: lessons.noMaterial });
  if (lessons !== null && lessons.drafts > 0) {
    issues.push({ kind: 'drafts', count: lessons.drafts });
  }
  if (lessons !== null && lessons.waiting > 0) {
    issues.push({ kind: 'waiting', count: lessons.waiting });
  }
  if (noPrice) issues.push({ kind: 'price' });
  return issues;
}

/** El primer curso de la lista con algo que subir. Solo ese lleva el botón lleno, para que haya uno por pantalla */
export const firstToFill = (
  courses: readonly { id: string }[],
  details: ReadonlyMap<string, HomeCourse>,
): string | null =>
  courses.find(({ id }) => {
    const detail = details.get(id);
    return (
      detail !== undefined &&
      courseIssues(detail).some(({ kind }) => kind === 'lessons' || kind === 'material')
    );
  })?.id ?? null;

/** Lo que Resumen deja en el estado de la navegación para que Mis cursos llegue con el formulario abierto */
export const openCourseForm = { createCourse: true } as const;

export const asksCourseForm = (state: unknown): boolean =>
  typeof state === 'object' &&
  state !== null &&
  (state as { createCourse?: unknown }).createCourse === true;
