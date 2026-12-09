// Rutas del carril Contenido. Video, tienda, Mis cursos y cuestionarios (bloques C). F0 lo deja vacío y registrado en router.tsx, para que los bloques de
// este carril agreguen aquí sus pantallas, con carga diferida, y no toquen router.tsx. Las rutas cuelgan del
// marco de la app (AppShell). Cada ruta nueva lleva su prueba
import type { RouteObject } from 'react-router';
import { contentLaneText } from '@/i18n/lanes/content';

const { paths } = contentLaneText;

export const contentRoutes: RouteObject[] = [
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
