// Rutas del carril Interfaz. Portada de venta, marca y textos de pregrado (bloques G1). Los bloques de este carril
// agregan aquí sus pantallas, con carga diferida, y no tocan router.tsx. Las rutas cuelgan del marco de la app
// (AppShell). Cada ruta nueva lleva su prueba
import type { RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';

/**
 * El registro anticipado de un curso próximo, /proximamente/:slug. Pública, sin cuenta y sin pago: está también en
 * PUBLIC_LANE_PREFIXES (screens.ts), para que se abra sin sesión y sin la compuerta de acceso. Solo en pregrado
 */
export const WAITLIST_ROUTE_PATH = `${waitlistLaneText.paths.prefix}:slug`;

export const waitlistRoutes: RouteObject[] = [
  {
    path: WAITLIST_ROUTE_PATH,
    lazy: async () => ({
      Component: (await import('@/features/waitlist/WaitlistScreen')).WaitlistRoute,
    }),
  },
];

export const landingRoutes: RouteObject[] = [...(isPregradoBuild() ? waitlistRoutes : [])];
