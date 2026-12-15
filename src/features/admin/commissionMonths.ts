// El mes de un corte de comisiones

/** El mes con letra, de un AAAA-MM-DD */
export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month.slice(0, 10)}T12:00:00Z`));
}
