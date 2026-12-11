// Rutas del carril Paneles de instructor y de administrador (bloques D). F0 lo deja vacío y registrado en router.tsx, para que los bloques de
// este carril agreguen aquí sus pantallas, con carga diferida, y no toquen router.tsx. Las rutas cuelgan del
// marco de la app (AppShell). Cada ruta nueva lleva su prueba
import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { panelsLaneText } from '@/i18n/lanes/panels';

const { paths } = panelsLaneText;

export const COURSE_ADMIN_CHILDREN = [
  'accesos',
  'compras',
  'devoluciones',
  'productos',
  'instructores',
  'invitaciones',
  'comisiones',
  'avisos',
  'resenas',
  'cupones',
  'perfiles',
  'blog',
  'registro-anticipado',
] as const;

// D2. El panel de cursos del administrador. Solo existe en la construcción de pregrado. Cada pantalla se baja
// aparte. El marco pide admin o dueño, y la base lo vuelve a pedir en cada función
const courseAdminRoutes: RouteObject[] = [
  {
    path: paths.courseAdmin,
    lazy: async () => ({
      Component: (await import('@/features/admin/CourseAdminArea')).CourseAdminArea,
    }),
    children: [
      {
        index: true,
        lazy: async () => ({
          Component: (await import('@/features/admin/CourseAdminArea')).CourseAdminIndex,
        }),
      },
      {
        path: 'accesos',
        lazy: async () => ({
          Component: (await import('@/features/admin/CourseAccessAdminScreen'))
            .CourseAccessAdminScreen,
        }),
      },
      {
        path: 'compras',
        lazy: async () => ({
          Component: (await import('@/features/admin/CourseOrdersAdminScreen'))
            .CourseOrdersAdminScreen,
        }),
      },
      // B2. Devoluciones de cursos, ahora dentro de las pestañas. El marco ya pide admin o dueño
      {
        path: 'devoluciones',
        lazy: async () => ({
          Component: (await import('@/features/admin/CourseRefundsAdminScreen'))
            .CourseRefundsAdminScreen,
        }),
      },
      {
        path: 'productos',
        lazy: async () => ({
          Component: (await import('@/features/admin/CourseProductsAdminScreen'))
            .CourseProductsAdminScreen,
        }),
      },
      {
        path: 'instructores',
        lazy: async () => ({
          Component: (await import('@/features/admin/CourseInstructorsAdminScreen'))
            .CourseInstructorsAdminScreen,
        }),
      },
      // E1. Promotores y atribución, la misma tarjeta que ya vive en la pantalla de cobros
      {
        path: 'invitaciones',
        lazy: async () => ({
          Component: (await import('@/features/admin/AttributionAdminCard')).AttributionAdminCard,
        }),
      },
      // E2. Libro de comisiones y corte mensual
      {
        path: 'comisiones',
        lazy: async () => ({
          Component: (await import('@/features/admin/CommissionsAdminScreen'))
            .CommissionsAdminScreen,
        }),
      },
      {
        path: 'avisos',
        lazy: async () => ({
          Component: (await import('@/features/admin/CourseAlertsAdminScreen'))
            .CourseAlertsAdminScreen,
        }),
      },
      // G3. Moderación de reseñas. Solo con la bandera courseReviews prendida (la pantalla misma lo revisa)
      {
        path: 'resenas',
        lazy: async () => ({
          Component: (await import('@/features/admin/ReviewsAdminScreen')).ReviewsAdminScreen,
        }),
      },
      // Cupones del carrito
      {
        path: 'cupones',
        lazy: async () => ({
          Component: (await import('@/features/admin/CouponsAdminScreen')).CouponsAdminScreen,
        }),
      },
      // Perfiles públicos de instructores. Solo con la bandera instructorProfiles prendida (la pantalla misma lo revisa)
      {
        path: 'perfiles',
        lazy: async () => ({
          Component: (await import('@/features/admin/InstructorProfilesAdminScreen'))
            .InstructorProfilesAdminScreen,
        }),
      },
      // Blog. Solo con la bandera blog prendida, la pestaña no sale sin ella
      {
        path: 'blog',
        lazy: async () => ({
          Component: (await import('@/features/blog/BlogAdminScreen')).BlogAdminScreen,
        }),
      },
      // Registro anticipado de los cursos próximos. Las funciones de la base piden admin o dueño y dispositivo activo
      {
        path: 'registro-anticipado',
        lazy: async () => ({
          Component: (await import('@/features/admin/WaitlistAdminScreen')).WaitlistAdminScreen,
        }),
      },
    ],
  },
];

// D1. El panel del instructor. Solo en pregrado. El marco pide instructor, admin o dueño, y la base lo vuelve a pedir
// en cada función. Las materias ajenas contestan como no encontradas
const lazyScreen = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => ({
  lazy: async () => ({ Component: (await load())[name] }),
});

const instructorRoutes: RouteObject[] = [
  {
    path: paths.instructor,
    lazy: async () => ({
      Component: (await import('@/features/instructor/InstructorArea')).InstructorArea,
    }),
    children: [
      {
        index: true,
        lazy: async () => ({
          Component: (await import('@/features/instructor/InstructorArea')).InstructorIndex,
        }),
      },
      {
        path: 'materias',
        ...lazyScreen(() => import('@/features/instructor/SubjectsScreen'), 'SubjectsScreen'),
      },
      {
        path: 'materias/:subjectId',
        ...lazyScreen(
          () => import('@/features/instructor/SubjectEditorScreen'),
          'SubjectEditorScreen',
        ),
      },
      {
        path: 'materias/:subjectId/clases/:lessonId',
        ...lazyScreen(
          () => import('@/features/instructor/LessonEditorScreen'),
          'LessonEditorScreen',
        ),
      },
      {
        path: 'alumnos',
        ...lazyScreen(() => import('@/features/instructor/StudentsScreen'), 'StudentsScreen'),
      },
      {
        path: 'ventas',
        ...lazyScreen(() => import('@/features/instructor/SalesScreen'), 'SalesScreen'),
      },
      {
        path: 'citas',
        ...lazyScreen(() => import('@/features/instructor/BookingScreen'), 'BookingScreen'),
      },
      // Perfil público del instructor. Solo con la bandera instructorProfiles prendida (la pantalla misma lo revisa)
      {
        path: 'perfil',
        ...lazyScreen(
          () => import('@/features/instructor/ProfileScreen'),
          'InstructorProfileScreen',
        ),
      },
    ],
  },
];

export const INSTRUCTOR_CHILDREN = [
  'materias',
  'materias/:subjectId',
  'materias/:subjectId/clases/:lessonId',
  'alumnos',
  'ventas',
  'citas',
  'perfil',
] as const;

export const panelsRoutes: RouteObject[] = isPregradoBuild()
  ? [...courseAdminRoutes, ...instructorRoutes]
  : [];
