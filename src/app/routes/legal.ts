// Rutas del carril Legal. Textos de persona física (bloque G2). Las rutas cuelgan del marco de la app
// (AppShell), con carga diferida, y no tocan router.tsx. Cada ruta nueva lleva su prueba (LegalScreen.test.tsx).
// La política de devoluciones es pública. Su ruta está también en PUBLIC_LANE_PATHS (screens.ts), para que se lea
// sin sesión y sin la compuerta de acceso, como el aviso y los términos
//
// La página de Ayuda (/ayuda) vive también aquí, porque junta el contacto y los enlaces a estos textos. Es pública, como
// ellos (PUBLIC_LANE_PATHS), y solo existe en la construcción de pregrado, que es de la que hablan sus preguntas
import type { RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { shellNavText } from '@/i18n/lanes/shellNav';

/** La política de devoluciones */
export const LEGAL_REFUNDS_PATH = '/devoluciones';

/** La página de Ayuda, con las preguntas frecuentes y el contacto */
export const HELP_PATH = shellNavText.paths.help;

export const helpRoutes: RouteObject[] = [
  {
    path: HELP_PATH,
    lazy: async () => ({
      Component: (await import('@/features/help/HelpScreen')).HelpScreen,
    }),
  },
];

export const legalRoutes: RouteObject[] = [
  {
    path: LEGAL_REFUNDS_PATH,
    lazy: async () => {
      const { RefundsScreen } = await import('@/features/legal/LegalScreen');
      return { Component: RefundsScreen };
    },
  },
  ...(isPregradoBuild() ? helpRoutes : []),
];
