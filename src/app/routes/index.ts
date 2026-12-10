// Rutas de todos los carriles del plan de pregrado, en un solo lugar. router.tsx solo importa este archivo
import { accessRoutes } from './access';
import { commerceRoutes } from './commerce';
import { contentRoutes } from './content';
import { panelsRoutes } from './panels';
import { peopleRoutes } from './people';
import { referralsRoutes } from './referrals';
import { migrationRoutes } from './migration';
import { landingRoutes } from './landing';
import { legalRoutes } from './legal';
import type { RouteObject } from 'react-router';

/** Rutas por carril, con el nombre del carril para las pruebas y los informes */
export const LANE_ROUTES = {
  access: accessRoutes,
  commerce: commerceRoutes,
  content: contentRoutes,
  panels: panelsRoutes,
  referrals: referralsRoutes,
  migration: migrationRoutes,
  landing: landingRoutes,
  legal: legalRoutes,
} as const satisfies Record<string, RouteObject[]>;

// Personas del administrador. Va aparte de los carriles, que la prueba de screenAudience fija por nombre
export const laneRoutes: RouteObject[] = [...Object.values(LANE_ROUTES).flat(), ...peopleRoutes];
