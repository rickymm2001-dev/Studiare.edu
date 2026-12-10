// Fechas del panel de cursos. La zona de la app es la de Mérida, sin horario de verano desde 2022 (UTC-6)
import { formatDateTime } from './format';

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

/** Fecha corta con hora para mostrar */
export const showDate = (iso: string): string => formatDateTime(iso);

const dateOnly = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'America/Merida',
});

/** Solo el día, con año, para vencimientos */
export const showDay = (iso: string): string => dateOnly.format(new Date(iso));
