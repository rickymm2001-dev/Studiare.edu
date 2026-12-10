// Rutas del carril Paneles de instructor y de administrador (bloques D). F0 lo deja vacío y registrado en router.tsx, para que los bloques de
// este carril agreguen aquí sus pantallas, con carga diferida, y no toquen router.tsx. Las rutas cuelgan del
// marco de la app (AppShell). Cada ruta nueva lleva su prueba
import type { RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { panelsLaneText } from '@/i18n/lanes/panels';

const { paths } = panelsLaneText;

export const COURSE_ADMIN_CHILDREN = [
  'accesos',
  'compras',
  'productos',
  'instructores',
  'invitaciones',
  'comisiones',
  'avisos',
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
          Component: (await import('@/features/admin/CommissionsAdminScreen')).CommissionsAdminScreen,
        }),
      },
      {
        path: 'avisos',
        lazy: async () => ({
          Component: (await import('@/features/admin/CourseAlertsAdminScreen'))
            .CourseAlertsAdminScreen,
        }),
      },
    ],
  },
];

export const panelsRoutes: RouteObject[] = isPregradoBuild() ? courseAdminRoutes : [];
