// Por qué no se guardó un cambio, dicho para el alumno. Si hay algo que corregir se dice eso, y si no, qué hacer
import type { StudentDateSaveResult } from '@/data/catalog/studentDates';
import type { CalendarDateKind } from '@/data/schemas/studentDates';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { studentDatesText } from '@/i18n/lanes/studentDates';

const text = studentDatesText.calendar;

export type SaveFailure = Extract<StudentDateSaveResult, { ok: false }>;

/** Los pendientes tienen su propio tope, así que el mensaje cambia con el tipo */
export function failureText(result: SaveFailure, kind?: CalendarDateKind): string {
  if (result.problem === 'too_many' && kind === 'pending') return calendarDatesText.tooManyPending;
  return result.problem ? text.problems[result.problem] : text.saveFailed[result.reason];
}
