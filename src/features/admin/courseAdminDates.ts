// Fechas del panel de cursos. La zona de la app es la de Mérida, sin horario de verano desde 2022 (UTC-6)
const DAY_MS = 86_400_000;

/**
 * El fin de un acceso a mano, de una fecha elegida (AAAA-MM-DD), al final de ese día en Mérida. null si no es
 * una fecha válida
 */
export function endOfDayIso(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const moment = new Date(`${date}T23:59:59-06:00`);
  return Number.isNaN(moment.getTime()) ? null : moment.toISOString();
}

/** Si el fin cae en el futuro y a lo más a cinco años (1830 días), que es lo que pide la base */
export function isAllowedEnd(iso: string, now: Date = new Date()): boolean {
  const diff = new Date(iso).getTime() - now.getTime();
  return diff > 0 && diff <= 1830 * DAY_MS;
}

// Con el año, porque una compra de diciembre y una de enero se confunden en una lista que cruza el año
const dateTime = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'America/Merida',
});

/** Fecha corta con año y hora, en la hora de Mérida, para mostrar */
export const showDate = (iso: string): string => dateTime.format(new Date(iso));

const dateOnly = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'America/Merida',
});

const isoDay = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'America/Merida',
});

/** El día de hoy en Mérida, AAAA-MM-DD. Con toISOString, de noche en México saldría ya el día siguiente */
export const todayInMerida = (now: Date = new Date()): string => isoDay.format(now);

/** Los meses con los que sale puesta la fecha de un acceso a mano. Se cambia antes de darlo */
const USUAL_MONTHS = 6;

/** El día en que termina un acceso de seis meses desde hoy, AAAA-MM-DD. Si ese mes es más corto, su último día */
export function usualEnd(now: Date = new Date()): string {
  const [year = 0, month = 1, day = 1] = todayInMerida(now).split('-').map(Number);
  const last = new Date(Date.UTC(year, month - 1 + USUAL_MONTHS + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + USUAL_MONTHS, Math.min(day, last)))
    .toISOString()
    .slice(0, 10);
}

/** Solo el día, con año, para vencimientos */
export const showDay = (iso: string): string => dateOnly.format(new Date(iso));
