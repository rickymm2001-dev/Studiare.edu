// Rutas del carril Interfaz. Portada de venta, marca y textos de pregrado (bloques G1). Los bloques de este carril agregan
// aquí sus pantallas, con carga diferida, y no tocan router.tsx. Las rutas cuelgan del marco de la app (AppShell).
// Cada ruta nueva lleva su prueba
import { redirect, type RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { blogLaneText } from '@/i18n/lanes/blog';
import { contentLaneText } from '@/i18n/lanes/content';
import { instructorsLaneText } from '@/i18n/lanes/instructors';

const { paths } = contentLaneText;

// Catálogo público de cursos y ficha de curso (replanteo). Se leen sin sesión, y son de la construcción de pregrado
// como la tienda de antes, así que en la del ENARM no tienen ruta. /cursos/:materia no es una pantalla, la materia es
// un filtro del catálogo
export const catalogRoutes: RouteObject[] = [
  {
    path: paths.store,
    lazy: async () => ({
      Component: (await import('@/features/catalog/CatalogScreen')).CatalogScreen,
    }),
  },
  {
    path: paths.subject,
    loader: ({ params }) =>
      redirect(`${paths.store}?materia=${encodeURIComponent(params.subjectSlug ?? '')}`),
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
    path: instructorsLaneText.paths.profile,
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
    path: blogLaneText.paths.index,
    lazy: async () => ({
      Component: (await import('@/features/blog/BlogListScreen')).BlogListScreen,
    }),
  },
  {
    path: blogLaneText.paths.post,
    lazy: async () => ({
      Component: (await import('@/features/blog/BlogPostScreen')).BlogPostScreen,
    }),
  },
];

export const landingRoutes: RouteObject[] = isPregradoBuild()
  ? [...catalogRoutes, ...blogRoutes]
  : [];
