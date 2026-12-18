// El modo de Mazos y de Buscar según el curso activo, en la construcción de pregrado. Mismo criterio que el candado de
// Repasar (ToolsGate.tsx). Sin curso activo quedan en consulta, se ve y se exporta, y no se crea ni se edita
import { AUDIENCE, type Audience } from '@/config/audience';
import { useToolsAccess, type UseToolsAccessOptions } from './useToolsAccess';

/**
 * open deja crear y editar. locked es sin curso activo, en consulta y con el aviso. unknown es que todavía no se sabe
 * o no se pudo comprobar, y entonces no se ofrece crear ni se dice que no hay acceso
 */
export type ToolsMode = 'open' | 'locked' | 'unknown';

/** En el ENARM las herramientas no dependen de un curso. No pregunta nada y deja pasar */
const ALWAYS_OPEN: UseToolsAccessOptions = { load: () => Promise.resolve(null), storage: null };

export interface ToolsModeState {
  mode: ToolsMode;
  /** No se pudo comprobar y no hay valor conocido. La pantalla avisa y deja reintentar */
  failed: boolean;
  retry: () => void;
}

export function useToolsMode(
  userId: string,
  options?: UseToolsAccessOptions,
  audience: Audience = AUDIENCE,
): ToolsModeState {
  const access = useToolsAccess(userId, audience === 'pregrado' ? options : ALWAYS_OPEN);
  if (audience !== 'pregrado') return { mode: 'open', failed: false, retry: access.retry };
  const mode = access.open === true ? 'open' : access.open === false ? 'locked' : 'unknown';
  return { mode, failed: mode === 'unknown' && access.failed, retry: access.retry };
}
