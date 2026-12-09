// Rutas del carril Legal. Textos de persona física (bloque G2). Las rutas cuelgan del marco de la app
// (AppShell), con carga diferida, y no tocan router.tsx. Cada ruta nueva lleva su prueba (LegalScreen.test.tsx).
// La política de devoluciones es pública. Su ruta está también en PUBLIC_LANE_PATHS (screens.ts), para que se lea
// sin sesión y sin la compuerta de acceso, como el aviso y los términos
import type { RouteObject } from 'react-router';

/** La política de devoluciones */
export const LEGAL_REFUNDS_PATH = '/devoluciones';

export const legalRoutes: RouteObject[] = [
  {
    path: LEGAL_REFUNDS_PATH,
    lazy: async () => {
      const { RefundsScreen } = await import('@/features/legal/LegalScreen');
      return { Component: RefundsScreen };
    },
  },
];
