// Rutas del carril Contenido. Video, tienda, Mis cursos y cuestionarios (bloques C). F0 lo deja vacío y registrado en router.tsx, para que los bloques de
// este carril agreguen aquí sus pantallas, con carga diferida, y no toquen router.tsx. Las rutas cuelgan del
// marco de la app (AppShell). Cada ruta nueva lleva su prueba
import { redirect, type RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { contentLaneText } from '@/i18n/lanes/content';
import { examPaths } from '@/i18n/lanes/examPaths';
import { fileCardsPaths } from '@/i18n/lanes/fileCardsPaths';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { supportLaneText } from '@/i18n/lanes/support';

const { paths } = contentLaneText;

// C2. Página de clase y Mis cursos. Son de la construcción de pregrado: en la del ENARM no tienen ruta, como las
// pantallas propias de esa audiencia que se esconden en la otra. El catálogo y la ficha de curso viven en
// routes/landing.ts (/cursos). Las direcciones de la tienda de antes solo redirigen a las nuevas, con la materia como
// filtro del catálogo y el bloque como ficha de curso
export const legacyStoreRoutes: RouteObject[] = [
  { path: paths.legacy.store, loader: () => redirect(paths.store) },
  {
    path: paths.legacy.subject,
    loader: ({ params }) =>
      redirect(`${paths.store}?materia=${encodeURIComponent(params.subjectSlug ?? '')}`),
  },
  {
    path: paths.legacy.block,
    loader: ({ params }) =>
      redirect(
        paths.block
          .replace(':subjectSlug', encodeURIComponent(params.subjectSlug ?? ''))
          .replace(':blockSlug', encodeURIComponent(params.blockSlug ?? '')),
      ),
  },
];

export const storeRoutes: RouteObject[] = [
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
  // Invitación a un grupo de estudio del seguimiento por WhatsApp y Meet. Sin la bandera courseSupport lleva a Mis cursos
  {
    path: supportLaneText.join.path,
    lazy: async () => ({
      Component: (await import('@/features/support/JoinGroupScreen')).JoinGroupScreen,
    }),
  },
  // C3. Reproductor de cuestionario
  {
    path: paths.quiz,
    lazy: async () => ({
      Component: (await import('@/features/quiz/QuizScreen')).QuizScreen,
    }),
  },
  // Mis calificaciones de un curso, con los intentos que guarda el servidor
  {
    path: paths.quizGrades,
    lazy: async () => ({
      Component: (await import('@/features/quiz/QuizGradesScreen')).QuizGradesScreen,
    }),
  },
];

// Simulador de parcial (docs/SIMULADOR_DE_PARCIAL.md). Cada pantalla revisa la bandera partialExam y sin ella lleva a
// Estudio
export const examRoutes: RouteObject[] = [
  {
    path: examPaths.index,
    lazy: async () => ({
      Component: (await import('@/features/partialExam/ExamIndexScreen')).ExamIndexScreen,
    }),
  },
  {
    path: examPaths.block,
    lazy: async () => ({
      Component: (await import('@/features/partialExam/ExamScreen')).ExamScreen,
    }),
  },
];

// Tarjetas desde tus archivos (docs/TARJETAS_DESDE_ARCHIVOS.md). La pantalla revisa la bandera fileCards y sin ella lleva
// a Repasar
export const fileCardsRoutes: RouteObject[] = [
  {
    path: fileCardsPaths.index,
    lazy: async () => ({
      Component: (await import('@/features/fileCards/FileCardsScreen')).FileCardsScreen,
    }),
  },
];

// La sesión de repaso y el editor de tarjeta en su propia dirección, dentro del marco de enfoque (AppShell). Mientras no
// exista la pantalla propia de cada una, su archivo de entrada lleva a la de hoy, a Repasar o a Mazos
export const studyRoutes: RouteObject[] = [
  {
    path: shellNavText.paths.reviewSession,
    lazy: async () => ({
      Component: (await import('@/features/review/session/ReviewSessionRoute')).ReviewSessionRoute,
    }),
  },
  {
    path: shellNavText.paths.cardEditor,
    lazy: async () => ({
      Component: (await import('@/features/decks/CardEditorRoute')).CardEditorRoute,
    }),
  },
];

export const contentRoutes: RouteObject[] = [
  ...(isPregradoBuild()
    ? [...legacyStoreRoutes, ...storeRoutes, ...examRoutes, ...fileCardsRoutes, ...studyRoutes]
    : []),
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
