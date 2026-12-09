// Rutas del carril Contenido. Video, tienda, Mis cursos y cuestionarios (bloques C). F0 lo deja vacío y registrado en router.tsx, para que los bloques de
// este carril agreguen aquí sus pantallas, con carga diferida, y no toquen router.tsx. Las rutas cuelgan del
// marco de la app (AppShell). Cada ruta nueva lleva su prueba
import type { RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { contentLaneText } from '@/i18n/lanes/content';

const { paths } = contentLaneText;

// C2. Tienda, fichas, página de clase y Mis cursos. Son de la construcción de pregrado: en la del ENARM no
// tienen ruta, como las pantallas propias de esa audiencia que se esconden en la otra
export const storeRoutes: RouteObject[] = [
  {
    path: paths.store,
    lazy: async () => ({
      Component: (await import('@/features/store/StoreScreen')).StoreScreen,
    }),
  },
  {
    path: paths.subject,
    lazy: async () => ({
      Component: (await import('@/features/store/SubjectScreen')).SubjectScreen,
    }),
  },
  {
    path: paths.block,
    lazy: async () => ({
      Component: (await import('@/features/store/BlockScreen')).BlockScreen,
    }),
  },
  {
    path: paths.lesson,
    lazy: async () => ({
      Component: (await import('@/features/store/LessonScreen')).LessonScreen,
    }),
  },
  {
    path: paths.myCourses,
    lazy: async () => ({
      Component: (await import('@/features/store/MyCoursesScreen')).MyCoursesScreen,
    }),
  },
  // C3. Reproductor de cuestionario
  {
    path: paths.quiz,
    lazy: async () => ({
      Component: (await import('@/features/quiz/QuizScreen')).QuizScreen,
    }),
  },
];

export const contentRoutes: RouteObject[] = [
  ...(isPregradoBuild() ? storeRoutes : []),
  // C1. El reproductor con datos de demostración, para verlo en pantalla. No se publica en producción. La página de
  // clase de verdad es de C2
  ...(import.meta.env.PROD
    ? []
    : [
        {
          path: paths.videoDemo,
          lazy: async () => ({
            Component: (await import('@/features/video/VideoDemoScreen')).VideoDemoScreen,
          }),
        } satisfies RouteObject,
      ]),
];
