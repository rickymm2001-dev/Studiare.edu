// Las capturas de la portada, por nombre. Es el único puente con src/assets/landing/shots.ts, que se arma con las imágenes.
// Las secciones piden cada captura por su nombre con <Shot name="clase-pc" /> y nunca importan un archivo
import { shots } from '@/assets/landing/shots';

export type ShotName =
  // Computadora, 1440 por 900
  | 'clase-pc'
  | 'repaso-pc'
  | 'mazos-pc'
  | 'apuntes-pc'
  | 'calendario-pc'
  | 'inicio-pc'
  | 'cuestionario-pc'
  | 'progreso-pc'
  | 'clase-pc-oscuro'
  | 'inicio-pc-oscuro'
  // Tableta, 1024 por 768
  | 'clase-tableta'
  | 'clase-tableta-oscuro'
  // Teléfono, 390 por 844
  | 'clase-tel'
  | 'clase-tel-oscuro'
  | 'calendario-tel'
  | 'inicio-tel'
  // Recortes de una sola pieza, al doble de densidad
  | 'corte-temario'
  | 'corte-notas-minuto'
  | 'corte-tarjeta-desde-nota'
  | 'corte-repaso'
  | 'corte-repaso-tel'
  | 'corte-cuestionario'
  | 'corte-progreso'
  | 'corte-mazos'
  | 'corte-calendario'
  | 'corte-hoy';

export interface ShotImage {
  /** El archivo chico y el grande. En los recortes son el mismo */
  small: string;
  large: string;
  width: number;
  height: number;
  alt: string;
}

export const SHOTS: Record<ShotName, ShotImage> = shots;

/** Las pantallas que también existen en oscuro */
const DARK_SHOTS: Partial<Record<ShotName, ShotName>> = {
  'clase-pc': 'clase-pc-oscuro',
  'inicio-pc': 'inicio-pc-oscuro',
  'clase-tableta': 'clase-tableta-oscuro',
  'clase-tel': 'clase-tel-oscuro',
};

/** La captura que toca según el modo. Sin versión oscura queda la clara */
export function shotFor(name: ShotName, dark: boolean): ShotImage {
  return SHOTS[(dark ? DARK_SHOTS[name] : undefined) ?? name];
}

/**
 * Los anchos reales de los dos archivos, para srcset. Salen de la forma de la pantalla, que es la de la lista fija de
 * capturas. Un recorte tiene un solo archivo y no lleva srcset
 */
export function shotSrcSet({ small, large, width, height }: ShotImage): string | undefined {
  if (small === large) return undefined;
  const ratio = width / height;
  const base = ratio < 1 ? 390 : ratio > 1.5 ? 960 : 800;
  return `${small} ${String(base)}w, ${large} ${String(base * 2)}w`;
}
