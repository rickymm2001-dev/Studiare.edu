// Cómo dejó el alumno su Calendario, guardado solo en este navegador y por cuenta. La vista, los calendarios apagados, si
// ve solo sus exámenes y si quiere los atajos de una tecla. Sin almacenamiento, o con un dato roto, el Calendario abre con
// todo a la vista
import { z } from 'zod';
import { CALENDAR_PREFS_KEY_PREFIX } from './calendarPrefsKey';

export { CALENDAR_PREFS_KEY_PREFIX };

/** De sobra para las materias de una cuenta. Las claves más viejas se olvidan */
const MAX_HIDDEN = 200;

const CalendarPrefsSchema = z.object({
  view: z.enum(['month', 'week', 'agenda']),
  hidden: z.array(z.string().min(1).max(100)).max(MAX_HIDDEN),
  onlyExams: z.boolean(),
  /** Los atajos de una tecla. Falta hasta que los apaga, y entonces están prendidos */
  shortcuts: z.boolean().optional(),
});
export type CalendarPrefs = z.infer<typeof CalendarPrefsSchema>;
export type CalendarView = CalendarPrefs['view'];

export const DEFAULT_CALENDAR_PREFS: CalendarPrefs = {
  view: 'month',
  hidden: [],
  onlyExams: false,
};

const keyOf = (userId: string): string => `${CALENDAR_PREFS_KEY_PREFIX}${userId}`;

export function readCalendarPrefs(userId: string): CalendarPrefs {
  try {
    const raw = localStorage.getItem(keyOf(userId));
    if (raw === null) return DEFAULT_CALENDAR_PREFS;
    const parsed = CalendarPrefsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_CALENDAR_PREFS;
  } catch {
    return DEFAULT_CALENDAR_PREFS;
  }
}

/** Si no se puede guardar, lo elegido vale mientras la pantalla siga abierta */
export function writeCalendarPrefs(userId: string, prefs: CalendarPrefs): void {
  try {
    localStorage.setItem(
      keyOf(userId),
      JSON.stringify({ ...prefs, hidden: prefs.hidden.slice(-MAX_HIDDEN) }),
    );
  } catch {
    // Almacenamiento lleno o bloqueado
  }
}

/** Prende o apaga un calendario */
export const toggleCalendar = (prefs: CalendarPrefs, key: string): CalendarPrefs => ({
  ...prefs,
  hidden: prefs.hidden.includes(key)
    ? prefs.hidden.filter((item) => item !== key)
    : [...prefs.hidden, key],
});
