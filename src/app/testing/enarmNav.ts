// El menú de la construcción del ENARM, para las pruebas del marco que se escribieron con él. NAV_BY_ROLE trae
// además Mis cursos y Tienda, que solo existen en pregrado (C2), así que esas pruebas piden el menú ya filtrado
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import type { Role } from '@/data/schemas/common';
import { navForRole, type RoleNav } from '../navigation';

const enarmFlags = (flag: FeatureFlag): boolean =>
  isFeatureEnabled(flag, { appEnv: 'development', stored: null, audience: 'enarm' });

export const enarmNav = (role: Role): RoleNav => navForRole(role, enarmFlags);
