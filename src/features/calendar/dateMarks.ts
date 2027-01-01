// Las fechas del alumno como las pinta el Calendario de pregrado, y la lista de sus calendarios. Una materia lleva su tono.
// La fecha solo trae el título de la materia, así que el tono sale de él, igual que del slug con que se nombra. Si el alumno
// le puso color, manda ese
import { withDetails, type CalendarDate, type StudentDate } from '@/data/catalog/studentDates';
import { DATE_COLORS, isExamKind, type DateColor } from '@/data/schemas/studentDates';
import {
  DONE_CALENDAR,
  PERSONAL_CALENDAR,
  REVIEWS_CALENDAR,
  subjectCalendar,
  upcomingMarks,
  type CalendarMark,
} from '@/engines/agenda';
import { t } from '@/i18n/es-MX';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { landingLaneText } from '@/i18n/lanes/landing';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { NEUTRAL_TONE, SUBJECT_TONE_CLASSES, subjectTone, type SubjectTone } from '@/ui/tones';
import { DATE_TONE_CLASSES, swatchOf, type DateTone } from './dateTones';

export interface DateMark extends CalendarMark {
  /** «Parcial» */
  short: string;
  /** El título que le puso o, sin él, «Parcial de Bioquímica» */
  title: string;
  /** El título con lo que es, su hora y si ya se hizo, para el lector de pantalla */
  long: string;
  note: string | null;
  tone: DateTone;
  /** «9 a 11 a. m.». null si es de todo el día */
  time: string | null;
  /** La fecha completa, para abrirla o cambiarla */
  date: CalendarDate;
}

export interface CalendarOption {
  key: string;
  label: string;
  /** La clase del cuadrito de color */
  swatch: string;
}

const slugOf = (title: string): string =>
  title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const toneOf = (title: string): SubjectTone => subjectTone(slugOf(title));

export const COLOR_TONES: Record<DateColor, SubjectTone> = {
  navy: 1,
  blue: 2,
  sky: 3,
  aqua: 4,
  lavender: 5,
  graphite: 6,
};
export const COLOR_OPTIONS = DATE_COLORS.map((color) => ({
  color,
  label: calendarDatesText.colors[color],
  swatch: swatchOf(COLOR_TONES[color]),
}));

/** El tono de una fecha. El color que le puso o, sin él, el de su materia. Sin materia ni color va en blanco */
export function dateTone(date: { color: DateColor | null; subjectTitle: string }): SubjectTone;
export function dateTone(date: Pick<CalendarDate, 'color' | 'subjectTitle'>): DateTone;
export function dateTone({ color, subjectTitle }: Pick<CalendarDate, 'color' | 'subjectTitle'>) {
  if (color !== null) return COLOR_TONES[color];
  return subjectTitle === null ? 'plain' : toneOf(subjectTitle);
}

/** La primera opción de la paleta, el color que trae la fecha si el alumno no elige otro */
export const autoColor = (subjectTitle: string | null, needsSubject = false) => ({
  ...(subjectTitle === null && !needsSubject
    ? { label: calendarDatesText.colorAutoNone, short: calendarDatesText.colorAutoNoneShort }
    : { label: calendarDatesText.colorAuto, short: calendarDatesText.colorAutoShort }),
  swatch: swatchOf(dateTone({ color: null, subjectTitle })),
});

/** El título que le puso o, sin él, el tipo y la materia */
export const nameOf = (date: Pick<CalendarDate, 'title' | 'kind' | 'subjectTitle'>): string =>
  date.title.trim() === ''
    ? studentDatesText.dateTitle(date.kind, date.subjectTitle)
    : date.title.trim();

const lowerFirst = (value: string): string =>
  value.charAt(0).toLocaleLowerCase('es-MX') + value.slice(1);

const calendarOf = (date: Pick<StudentDate, 'subjectId'>): string =>
  date.subjectId === null ? PERSONAL_CALENDAR : subjectCalendar(date.subjectId);

const markOf = (date: CalendarDate): DateMark => {
  const title = nameOf(date);
  const time =
    date.startsAt === null ? null : calendarDatesText.timeRange(date.startsAt, date.endsAt);
  const done = date.kind === 'pending' && date.doneAt !== null;
  // Con título propio hace falta decir qué es. «Otra fecha» no dice nada, y ahí basta su materia
  const what =
    date.title.trim() === ''
      ? null
      : date.kind === 'other'
        ? date.subjectTitle
        : lowerFirst(studentDatesText.dateTitle(date.kind, date.subjectTitle));
  return {
    id: date.id,
    day: date.day,
    calendar: calendarOf(date),
    exam: isExamKind(date.kind),
    done,
    short: studentDatesText.kinds[date.kind],
    title,
    long: [title, what, time, done ? calendarDatesText.done : null]
      .filter((part) => part !== null)
      .join(', '),
    note: date.note === '' ? null : date.note,
    tone: dateTone(date),
    time,
    date,
  };
};

export const dateMarks = (dates: readonly (StudentDate | CalendarDate)[]): DateMark[] =>
  dates.map((date) => markOf('doneAt' in date ? date : withDetails(date)));

const weight = (mark: DateMark): number => (mark.exam ? 0 : mark.done === true ? 2 : 1);

/** Las fechas de un día para donde no caben todas. Los exámenes van primero y lo ya hecho al final */
export const byWeight = (marks: readonly DateMark[]): DateMark[] =>
  [...marks].sort((a, b) => weight(a) - weight(b));

/**
 * Lo que sigue. Lo del día elegido ya está arriba, en Mi día, y aquí no se repite. El próximo examen sale siempre, aunque
 * antes haya tantos pendientes que ocupen todos los lugares
 */
export function nextMarks(
  marks: readonly DateMark[],
  { today, selected, limit }: { today: string; selected: string; limit: number },
): { mark: DateMark; days: number }[] {
  const all = upcomingMarks(marks, today, marks.length).filter(({ mark }) => mark.day !== selected);
  const first = all.slice(0, limit);
  const exam = all.find(({ mark }) => mark.exam);
  return exam === undefined || first.includes(exam) ? first : [...first.slice(0, -1), exam];
}

/** Un calendario por materia con fechas, el personal si hay fechas sin materia, y siempre los repasos y lo hecho */
export function calendarOptions(
  dates: readonly Pick<StudentDate, 'subjectId' | 'subjectTitle'>[],
): CalendarOption[] {
  const subjects = new Map<string, CalendarOption>();
  for (const date of dates) {
    if (date.subjectId === null) continue;
    subjects.set(calendarOf(date), {
      key: calendarOf(date),
      label: date.subjectTitle ?? studentDatesText.kinds.other,
      swatch: DATE_TONE_CLASSES[dateTone({ color: null, subjectTitle: date.subjectTitle })].solid,
    });
  }
  return [
    ...[...subjects.values()].sort((a, b) => a.label.localeCompare(b.label, 'es-MX')),
    ...(dates.some((date) => date.subjectId === null)
      ? [
          {
            key: PERSONAL_CALENDAR,
            label: studentCalendarText.calendars.personal,
            swatch: SUBJECT_TONE_CLASSES[NEUTRAL_TONE].solid,
          },
        ]
      : []),
    { key: REVIEWS_CALENDAR, label: t.calendar.legendItems.reviews, swatch: 'bg-indicator' },
    { key: DONE_CALENDAR, label: landingLaneText.calendar.legendDone, swatch: 'bg-line-strong' },
  ];
}
