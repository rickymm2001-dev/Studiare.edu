// Cómo se escriben los días en Inicio. Son días de calendario, así que se formatean en UTC para que no se corran
const format = (day: string, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat('es-MX', { ...options, timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`),
  );

/** Lunes 11 de enero */
export const titleDay = (day: string): string => {
  const text = format(day, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  return `${text.charAt(0).toLocaleUpperCase('es-MX')}${text.slice(1)}`;
};
/** 25 de enero de 2027 */
export const longDay = (day: string): string =>
  format(day, { day: 'numeric', month: 'long', year: 'numeric' });
/** jueves 14 */
export const weekdayAndNumber = (day: string): string =>
  `${format(day, { weekday: 'long' })} ${String(Number(day.slice(8)))}`;
/** 7 de febrero */
export const dayAndMonth = (day: string): string => format(day, { day: 'numeric', month: 'long' });
/** 7 feb */
export const dayAndShortMonth = (day: string): string =>
  format(day, { day: 'numeric', month: 'short' }).replace('.', '');
export const shortWeekday = (day: string): string =>
  format(day, { weekday: 'short' }).replace('.', '');
export const longWeekday = (day: string): string => format(day, { weekday: 'long' });
export const shortMonth = (day: string): string => format(day, { month: 'short' }).replace('.', '');
export const weekdayLetter = (day: string): string => format(day, { weekday: 'narrow' });
