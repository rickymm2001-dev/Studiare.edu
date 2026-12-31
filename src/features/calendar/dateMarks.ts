// Las fechas del alumno como las pinta el Calendario de pregrado, y la lista de sus calendarios. Una materia lleva su tono.
// La fecha solo trae el título de la materia, así que el tono sale de él, igual que del slug con que se nombra
import type { StudentDate } from '@/data/catalog/studentDates';
import {
  DONE_CALENDAR,
  PERSONAL_CALENDAR,
  REVIEWS_CALENDAR,
  subjectCalendar,
  type CalendarMark,
} from '@/engines/agenda';
import { t } from '@/i18n/es-MX';
import { landingLaneText } from '@/i18n/lanes/landing';
import { studentCalendarText } from '@/i18n/lanes/studentCalendar';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { NEUTRAL_TONE, SUBJECT_TONE_CLASSES, subjectTone, type SubjectTone } from '@/ui/tones';

export interface DateMark extends CalendarMark {
  /** «Parcial» */
  short: string;
  /** «Parcial de Bioquímica» */
  title: string;
  note: string | null;
  tone: SubjectTone;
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

const toneOf = (title: string | null): SubjectTone =>
  title === null ? NEUTRAL_TONE : subjectTone(slugOf(title));

const calendarOf = (date: StudentDate): string =>
  date.subjectId === null ? PERSONAL_CALENDAR : subjectCalendar(date.subjectId);

export const dateMarks = (dates: readonly StudentDate[]): DateMark[] =>
  dates.map((date) => ({
    id: date.id,
    day: date.day,
    calendar: calendarOf(date),
    exam: date.kind !== 'other',
    short: studentDatesText.kinds[date.kind],
    title: studentDatesText.dateTitle(date.kind, date.subjectTitle),
    note: date.note === '' ? null : date.note,
    tone: toneOf(date.subjectTitle),
  }));

/** Un calendario por materia con fechas, el personal si hay fechas sin materia, y siempre los repasos y lo hecho */
export function calendarOptions(dates: readonly StudentDate[]): CalendarOption[] {
  const subjects = new Map<string, CalendarOption>();
  for (const date of dates) {
    if (date.subjectId === null) continue;
    subjects.set(calendarOf(date), {
      key: calendarOf(date),
      label: date.subjectTitle ?? studentDatesText.kinds.other,
      swatch: SUBJECT_TONE_CLASSES[toneOf(date.subjectTitle)].solid,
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
