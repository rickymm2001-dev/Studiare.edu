// Rutas del carril Paneles. El tablero del instructor, la página de un curso y las direcciones viejas. El tablero de
// administración es el índice de /admin y lo pone router.tsx. Solo existen en la construcción de pregrado. Cada pantalla
// se baja aparte. El marco pide el rol y la base lo vuelve a pedir en cada función
import type { ComponentType } from 'react';
import { replace, type RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { MOVED_PANELS, panelsNav } from '@/i18n/lanes/panelsNav';

const lazyScreen = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => ({
  lazy: async () => ({ Component: (await load())[name] }),
});

/** El tablero de administración, para el índice de /admin */
export const adminBoardRoute: RouteObject = {
  index: true,
  ...lazyScreen(() => import('@/features/admin/AdminBoardScreen'), 'AdminBoardScreen'),
};

const course = () => import('@/features/instructor/SubjectEditorScreen');

const instructorRoutes: RouteObject = {
  path: panelsNav.paths.instructor,
  ...lazyScreen(() => import('@/features/instructor/InstructorArea'), 'InstructorArea'),
  children: [
    {
      index: true,
      ...lazyScreen(
        () => import('@/features/instructor/InstructorBoardScreen'),
        'InstructorBoardScreen',
      ),
    },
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

/** Una dirección vieja lleva a su panel antes de pintar nada, y no deja rastro en el historial */
const movedRoutes: RouteObject[] = Object.entries(MOVED_PANELS).map(([path, to]) => ({
  path,
  loader: () => replace(to),
}));

export const panelsRoutes: RouteObject[] = isPregradoBuild()
  ? [instructorRoutes, ...movedRoutes]
  : [];
