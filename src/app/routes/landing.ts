// Rutas del carril Interfaz. Portada de venta, marca y textos de pregrado (bloques G1). Los bloques de este carril agregan
// aquí sus pantallas, con carga diferida, y no tocan router.tsx. Las rutas cuelgan del marco de la app (AppShell).
// Cada ruta nueva lleva su prueba
import type { RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { contentLaneText } from '@/i18n/lanes/content';
import {
  alumniPaths,
  blogPaths,
  instructorPaths,
  landingPath,
  waitlistPaths,
} from '@/i18n/lanes/publicPaths';

const { paths } = contentLaneText;

// La portada en /portada, la misma que pinta la raíz a quien no tiene sesión. Aquí se ve siempre
export const portadaRoute: RouteObject = {
  path: landingPath,
  lazy: async () => ({
    Component: (await import('@/features/landing/LandingScreen')).LandingScreen,
  }),
};

// Catálogo público de cursos y ficha de curso (replanteo). Se leen sin sesión, y son de la construcción de pregrado
// como la tienda de antes, así que en la del ENARM no tienen ruta. /cursos/:materia depende de la bandera courseCart,
// que lee su pantalla al pintarse y no este archivo. Apagada, la materia es un filtro del catálogo y la dirección lleva
// a /cursos?materia=. Prendida, es la ficha nueva del curso (la materia completa) y /cursos/:materia/:bloque lleva a
// ella con esa unidad desplegada
export const catalogRoutes: RouteObject[] = [
  {
    path: paths.store,
    lazy: async () => ({
      Component: (await import('@/features/catalog/CatalogScreen')).CatalogScreen,
    }),
  },
  {
    path: paths.subject,
    lazy: async () => ({
      Component: (await import('@/features/catalog/next/CourseScreenRoute')).CourseScreenRoute,
    }),
  },
  {
    path: paths.block,
    lazy: async () => ({
      Component: (await import('@/features/catalog/CourseDetailScreen')).CourseDetailScreen,
    }),
  },
  // Perfil público del instructor. Se lee sin sesión y solo existe con la bandera instructorProfiles (la pantalla
  // misma lo revisa)
  {
    path: instructorPaths.profile,
    lazy: async () => ({
      Component: (await import('@/features/instructors/InstructorProfileScreen'))
        .InstructorProfileScreen,
    }),
  },
];

// Blog público (docs/BLOG.md). La lista y cada entrada se leen sin sesión y solo existen con la bandera blog (cada pantalla
// la revisa y, apagada, lleva a la portada)
export const blogRoutes: RouteObject[] = [
  {
    path: blogPaths.index,
    lazy: async () => ({
      Component: (await import('@/features/blog/BlogListScreen')).BlogListScreen,
    }),
  },
  {
    path: blogPaths.post,
    lazy: async () => ({
      Component: (await import('@/features/blog/BlogPostScreen')).BlogPostScreen,
    }),
  },
];

/**
 * El registro anticipado de un curso próximo, /proximamente/:slug. Pública, sin cuenta y sin pago: está también en
 * PUBLIC_LANE_PREFIXES (screens.ts), para que se abra sin sesión y sin la compuerta de acceso. Solo en pregrado
 */
export const WAITLIST_ROUTE_PATH = `${waitlistPaths.prefix}:slug`;

export const waitlistRoutes: RouteObject[] = [
  {
    path: WAITLIST_ROUTE_PATH,
    lazy: async () => ({
      Component: (await import('@/features/waitlist/WaitlistScreen')).WaitlistRoute,
    }),
  },
];

// La encuesta de exalumnos (docs/RESENAS_EXALUMNOS.md). Pública, sin cuenta. La abre el servidor con la bandera
// alumniReviews, y cerrada lo dice. El recorrido del prototipo solo se pinta sin nube y fuera de producción
export const alumniRoutes: RouteObject[] = [
  {
    path: alumniPaths.survey,
    lazy: async () => ({
      Component: (await import('@/features/alumniReviews/AlumniSurveyScreen')).AlumniSurveyRoute,
    }),
  },
  {
    path: alumniPaths.noe,
    lazy: async () => ({
      Component: (await import('@/features/alumniReviews/AlumniSurveyScreen')).AlumniNoeSurveyRoute,
    }),
  },
  {
    path: alumniPaths.prototype,
    lazy: async () => ({
      Component: (await import('@/features/alumniReviews/AlumniPrototypeScreen'))
        .AlumniPrototypeRoute,
    }),
  },
];

export const landingRoutes: RouteObject[] = isPregradoBuild()
  ? [portadaRoute, ...catalogRoutes, ...blogRoutes, ...waitlistRoutes, ...alumniRoutes]
  : [];
