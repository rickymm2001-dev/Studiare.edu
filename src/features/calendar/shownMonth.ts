// De qué mes hablan el calendario chico y Este mes mientras se ve la semana, que puede tocar dos
import { yearMonthOf, type YearMonth } from '@/engines/studyCalendar';

/**
 * El mes del día elegido. Si ese día no está a la vista, el que tiene más días, que siempre es el del día de en medio, porque
 * van seguidos y son nones
 */
export const monthOfDays = (days: readonly string[], selected: string): YearMonth =>
  yearMonthOf(days.includes(selected) ? selected : (days[Math.floor(days.length / 2)] ?? selected));
