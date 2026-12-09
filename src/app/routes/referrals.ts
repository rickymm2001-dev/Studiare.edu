// Rutas del carril Referidos. Enlaces, comisiones y créditos (bloques E). Los bloques de este carril agregan aquí sus
// pantallas, con carga diferida, y no tocan router.tsx. Las rutas cuelgan del marco de la app (AppShell). Cada ruta
// nueva lleva su prueba
import type { RouteObject } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { referralsLaneText } from '@/i18n/lanes/referrals';

const { paths } = referralsLaneText;

/** El prefijo del enlace que se comparte. Es público: se abre sin cuenta (PUBLIC_LANE_PREFIXES en screens.ts) */
export const INVITE_LANDING_PREFIX = '/i/';

// E1. Invitar y el enlace que se comparte. Son de la construcción de pregrado: en la del ENARM no tienen ruta y sus
// referidos de Party siguen como estaban
export const inviteRoutes: RouteObject[] = [
  {
    path: paths.invite,
    lazy: async () => ({
      Component: (await import('@/features/invite/InviteScreen')).InviteScreen,
    }),
  },
  {
    path: paths.inviteLanding,
    lazy: async () => ({
      Component: (await import('@/features/invite/InviteLanding')).InviteLanding,
    }),
  },
];

export const referralsRoutes: RouteObject[] = [...(isPregradoBuild() ? inviteRoutes : [])];
