// Los repasos programados como eventos de calendario, para el archivo .ics de pregrado. En el ENARM el .ics lleva el
// plan por semanas hasta el examen. En pregrado no hay examen ni plan por semanas, así que lo que se lleva al
// calendario es lo que el Calendario sí muestra, los repasos que ya están programados día por día. Sin React ni
// fechas del sistema. No trae fechas de exámenes
import type { CalendarEvent } from '@/engines/studyCalendar';

export interface ReviewDay {
  /** AAAA-MM-DD */
  day: string;
  reviews: number;
  newCards: number;
}

export interface ReviewEventLabels {
  /** El título del evento, con cuántas tarjetas tocan ese día */
  title: (cards: number) => string;
  description: string;
}

/**
 * Un evento de día completo por cada día, de hoy en adelante, que tiene tarjetas por repasar. La clave de cada
 * evento sale del día, así volver a bajar el archivo actualiza el mismo evento en vez de duplicarlo
 */
export function reviewEvents(
  days: readonly ReviewDay[],
  today: string,
  labels: ReviewEventLabels,
): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  for (const { day, reviews, newCards } of days) {
    const cards = reviews + newCards;
    if (day < today || !(cards > 0)) continue;
    events.push({
      uid: `repasos-${day.replaceAll('-', '')}`,
      day,
      title: labels.title(cards),
      description: labels.description,
    });
  }
  return events.sort((a, b) => a.day.localeCompare(b.day));
}
