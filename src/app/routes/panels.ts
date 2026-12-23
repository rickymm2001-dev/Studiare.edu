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

/** Inicio y los apartados de administración, para adentro de /admin */
export const adminSectionRoutes: RouteObject[] = [
  home,
  ...[...Object.values(panelsNav.adminPanels), ...Object.values(panelsNav.adminDrawers)].map(
    section,
  ),
];

const course = () => import('@/features/instructor/SubjectEditorScreen');

const instructorRoutes: RouteObject = {
  path: panelsNav.paths.instructor,
  ...lazyScreen(() => import('@/features/instructor/InstructorArea'), 'InstructorArea'),
  children: [
    home,
    ...Object.values(panelsNav.instructorPanels).map(section),
    // La página de un curso. Una clase se abre ahí mismo, y la dirección que tenía antes lleva a su renglón
    { path: 'materias/:subjectId', ...lazyScreen(course, 'SubjectEditorScreen') },
    {
      path: 'materias/:subjectId/clases/:lessonId',
      loader: ({ params }) =>
        replace(
          `${panelsNav.paths.instructor}/materias/${params.subjectId ?? ''}#clase-${params.lessonId ?? ''}`,
        ),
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
