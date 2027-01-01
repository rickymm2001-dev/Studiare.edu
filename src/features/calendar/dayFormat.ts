// Cómo escribe los días el Calendario de pregrado. Son días de calendario, así que se formatean en UTC para que no se corran
const formatter = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('es-MX', { ...options, timeZone: 'UTC' });
  return (day: string): string => format.format(new Date(`${day}T12:00:00Z`));
};

/** lunes, 11 de enero */
export const longDay = formatter({ weekday: 'long', day: 'numeric', month: 'long' });
/** 11 de enero */
export const dayAndMonth = formatter({ day: 'numeric', month: 'long' });
/** 11 de ene */
export const shortDay = formatter({ day: 'numeric', month: 'short' });
/** lun */
export const shortWeekday = formatter({ weekday: 'short' });
export const weekdayName = formatter({ weekday: 'long' });
/** enero de 2027 */
export const monthAndYear = formatter({ month: 'long', year: 'numeric' });
export const monthName = formatter({ month: 'long' });

/** jueves 14 */
export const weekdayAndNumber = (day: string): string =>
  `${weekdayName(day)} ${String(Number(day.slice(8)))}`;
