// Rutas del carril Paneles. Los apartados de Administración y del Panel del instructor, la página de un curso y las
// direcciones viejas. El marco de cada panel (AdminArea e InstructorArea) pinta el menú y el apartado de la dirección, así
// que aquí cada apartado solo dice que existe. Los de administración los pone router.tsx dentro de /admin. Solo existen en
// la construcción de pregrado. El marco pide el rol y la base lo vuelve a pedir en cada función
import type { ComponentType } from 'react';
import { replace, type RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { MOVED_PANELS, panelsNav } from '@/i18n/lanes/panelsNav';

const lazyScreen = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => ({
  lazy: async () => ({ Component: (await load())[name] }),
});

/** Lo pinta el marco del panel, que se queda puesto al cambiar de apartado */
const PaintedByFrame = () => null;
const section = (path: string): RouteObject => ({ path, Component: PaintedByFrame });
const home: RouteObject = { index: true, Component: PaintedByFrame };

/** Inicio y los apartados de administración, para adentro de /admin. Van también los que hoy son una pestaña de otro, que el
 * marco lleva a la suya sin perder el estado de la navegación */
export const adminSectionRoutes: RouteObject[] = [
  home,
  ...[...Object.values(panelsNav.adminPanels), ...Object.values(panelsNav.adminDrawers)].map(
    section,
  ),
];

const course = () => import('@/features/instructor/SubjectEditorScreen');
const bulk = () => import('@/features/instructor/BulkUploadScreen');
const lesson = () => import('@/features/instructor/lesson/LessonEditorScreen');
const quiz = () => import('@/features/instructor/QuizEditorScreen');

const instructorRoutes: RouteObject = {
  path: panelsNav.paths.instructor,
  ...lazyScreen(() => import('@/features/instructor/InstructorArea'), 'InstructorArea'),
  children: [
    home,
    ...Object.values(panelsNav.instructorPanels).map(section),
    // La página de un curso
    { path: 'materias/:subjectId', ...lazyScreen(course, 'SubjectEditorScreen') },
    // Cada una con su archivo de entrada. Por ahora llevan a la página del curso, donde hoy se hace lo suyo
    {
      path: 'materias/:subjectId/unidades/:blockId/subir',
      ...lazyScreen(bulk, 'BulkUploadScreen'),
    },
    { path: 'materias/:subjectId/clases/:lessonId', ...lazyScreen(lesson, 'LessonEditorScreen') },
    {
      path: 'materias/:subjectId/cuestionarios/:quizId',
      ...lazyScreen(quiz, 'QuizEditorScreen'),
    },
  ],
};

/** Una dirección vieja lleva a su apartado antes de pintar nada, y no deja rastro en el historial */
const movedRoutes: RouteObject[] = Object.entries(MOVED_PANELS).map(([path, to]) => ({
  path,
  loader: () => replace(to),
}));

export const panelsRoutes: RouteObject[] = isPregradoBuild()
  ? [instructorRoutes, ...movedRoutes]
  : [];
