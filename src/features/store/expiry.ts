// Cuánto falta para que venza un acceso
const DAY_MS = 86_400_000;

/** Cuántos días faltan para la fecha, redondeado hacia arriba. Negativo si ya pasó */
export function daysLeft(endsAtIso: string, now: Date): number {
  return Math.ceil((Date.parse(endsAtIso) - now.getTime()) / DAY_MS);
}

/** Desde cuántos días antes del vencimiento se avisa */
export const EXPIRY_WARNING_DAYS = 30;
