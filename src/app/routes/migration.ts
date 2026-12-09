// Rutas del carril Migración. Alumnos, compras y correos (bloques M). F0 lo deja vacío y registrado en router.tsx, para que los bloques de
// este carril agreguen aquí sus pantallas, con carga diferida, y no toquen router.tsx. Las rutas cuelgan del
// marco de la app (AppShell). Cada ruta nueva lleva su prueba
import type { RouteObject } from 'react-router';
import { migrationLaneText } from '@/i18n/lanes/migration';

/**
 * M3. Crear contraseña, a donde lleva el correo de migración. Pública: está también en PUBLIC_LANE_PATHS
 * (screens.ts), para que se abra sin sesión y sin la compuerta de acceso
 */
export const CREATE_PASSWORD_PATH = migrationLaneText.paths.createPassword;

export const migrationRoutes: RouteObject[] = [
  {
    path: CREATE_PASSWORD_PATH,
    lazy: async () => ({
      Component: (await import('@/features/migration/CreatePasswordScreen')).CreatePasswordScreen,
    }),
  },
];
