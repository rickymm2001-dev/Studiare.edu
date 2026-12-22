/**
 * Espera entre reintentos de la sincronización (D-095).
 *
 * Qué hace. Dice cuánto esperar antes del siguiente intento cuando una sincronización falla.
 * Va aparte de sync.ts porque el programador viaja en el JavaScript inicial, y lo demás de la
 * sincronización, con sus esquemas, baja hasta que hay sesión.
 * Entradas. Cuántos intentos seguidos han fallado.
 * Salidas. Los milisegundos de espera.
 * Método. Se duplica en cada falla.
 * Umbrales. Empieza en 5 segundos y nunca pasa de 5 minutos.
 */
export const RETRY_BASE_MS = 5_000;
export const RETRY_MAX_MS = 5 * 60_000;

/** Espera antes del siguiente intento tras fallar. 5 s, 10 s, 20 s y así hasta 5 minutos */
export function retryDelayMs(failures: number): number {
  if (failures <= 0) return 0;
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** (failures - 1));
}
