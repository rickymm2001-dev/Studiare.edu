// Modo enfoque (respuesta 82 del plan del cambio, bloque B7). Un solo lugar para saber si el alumno
// pidió ocultar tablas, XP, nivel, racha, retos y las misiones de hoy (4.12). Los duelos se quedan,
// porque son un compromiso de uno a uno que el alumno eligió. Vive en la apariencia de este dispositivo.
// En pregrado no hay XP, niveles, racha ni retos, así que siempre está prendido y no tiene interruptor
import { isPregradoBuild } from '@/config/audience';
import { usePreferences } from './preferences';

/** true cuando el alumno prendió el modo enfoque en Configuración, sección Apariencia. Siempre en pregrado */
export function useFocusMode(): boolean {
  const on = usePreferences((state) => state.appearance.focusMode);
  return on || isPregradoBuild();
}
