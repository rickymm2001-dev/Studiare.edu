// Rutas del carril Interfaz. Portada de venta, marca y textos de pregrado (bloques G1). Los bloques de este carril agregan
// aquí sus pantallas, con carga diferida, y no tocan router.tsx. Las rutas cuelgan del marco de la app (AppShell).
// Cada ruta nueva lleva su prueba
import { redirect, type RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { contentLaneText } from '@/i18n/lanes/content';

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
];

export const landingRoutes: RouteObject[] = isPregradoBuild() ? catalogRoutes : [];
