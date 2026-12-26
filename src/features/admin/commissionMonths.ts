// El mes de un corte de comisiones, y el día de un pago anotado. Los dos llegan como AAAA-MM-DD, sin hora, así que se leen
// a mediodía en UTC para que la zona de quien los ve no los mueva al día anterior

/** El mes con letra, de un AAAA-MM-DD */
export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month.slice(0, 10)}T12:00:00Z`));
}

/** El día corto con año, de un AAAA-MM-DD */
export function dayLabel(day: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day.slice(0, 10)}T12:00:00Z`));
}
