// La velocidad que el alumno eligió en el reproductor, guardada en este dispositivo. Vale para todas las clases y
// para la siguiente vez que entra. Es del dispositivo y no de la cuenta, porque quien estudia en el teléfono y en la
// computadora suele querer una velocidad distinta en cada uno. Solo se aceptan las velocidades de la lista. Un valor
// roto o de otra versión se lee como velocidad normal. Sin almacenamiento no se recuerda y la clase funciona igual

const KEY = 'studiare.clase.velocidad.v1';

/** Las velocidades que ofrece la barra de Studiare */
export const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export const DEFAULT_PLAYBACK_RATE = 1;

const isKnownRate = (value: unknown): value is number =>
  typeof value === 'number' && (PLAYBACK_RATES as readonly number[]).includes(value);

/** La velocidad guardada. La normal si no hay, si no se puede leer o si no es de la lista */
export function readSavedRate(): number {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return DEFAULT_PLAYBACK_RATE;
    const parsed: unknown = JSON.parse(raw);
    return isKnownRate(parsed) ? parsed : DEFAULT_PLAYBACK_RATE;
  } catch {
    return DEFAULT_PLAYBACK_RATE;
  }
}

/** Guarda la velocidad elegida. Una que no es de la lista no se guarda */
export function saveRate(rate: number): void {
  if (!isKnownRate(rate)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(rate));
  } catch {
    // Sin almacenamiento no se recuerda
  }
}
