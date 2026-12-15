// Qué pantallas existen en cada audiencia (D-152). Aparte de screens.ts, que es solo datos y lo leen también
// scripts de Node
import { AUDIENCE, type Audience } from '@/config/audience';
import type { ScreenKey } from './screens';

/**
 * Pantallas propias del ENARM (D-152, 4.8 del plan de pregrado). En la construcción de pregrado no tienen
 * ruta ni lugar en el menú. El código de cada una se conserva y vuelve con VITE_AUDIENCE=enarm. Las de
 * administración quedaron en el tablero de /admin, y la suscripción del ENARM en Mis compras
 */
export const ENARM_ONLY_SCREEN_KEYS = [
  'question',
  'feedback',
  'sessionSummary',
  'simulatorSetup',
  'exam',
  'examResults',
  'tutor',
  'party',
  'questionBank',
  'questionEditor',
  'agreement',
  'aiDrafts',
  'contentReports',
  'bankImport',
  'aiAudit',
  'bankAdmin',
  'physicianReviews',
  'calibrationAdmin',
  'subscription',
  'survey',
  'adminUsers',
  'adminBilling',
  'aiCosts',
  'adminSettings',
  'deckCatalogAdmin',
] as const satisfies readonly ScreenKey[];

/** Si la pantalla existe en la construcción de esa audiencia */
export function isScreenAvailable(key: ScreenKey, audience: Audience = AUDIENCE): boolean {
  return audience === 'enarm' || !(ENARM_ONLY_SCREEN_KEYS as readonly ScreenKey[]).includes(key);
}
