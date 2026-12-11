// Fechas del blog. Fecha larga en español de México, en la zona de Mérida, que es la del equipo
const formatter = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'America/Merida',
});

export const blogDate = (iso: string): string => formatter.format(new Date(iso));
