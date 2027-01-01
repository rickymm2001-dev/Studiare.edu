// El borrador de una fecha mientras se escribe, y cómo pasa de una fecha guardada al formulario y de ahí a lo que se manda.
// Funciones puras, sin React
import { sharedExam, type CalendarDate, type CalendarDateInput } from '@/data/catalog/studentDates';
import {
  isExamKind,
  type CalendarDateKind,
  type DateColor,
  type ExamKind,
} from '@/data/schemas/studentDates';
import { clockOf, DEFAULT_MINUTES, minutesOf, type DateSpan } from '@/engines/agenda';

/** Lo primero que se elige. Un examen trae después su tipo y la casilla del instructor */
export type DateGroup = 'exam' | 'pending' | 'other';

export interface DateDraft {
  /** null es una nueva */
  id: string | null;
  kind: CalendarDateKind;
  subjectId: string | null;
  day: string;
  title: string;
  note: string;
  allDay: boolean;
  /** HH:MM, o vacío si borró el campo */
  startsAt: string;
  /** Vacío es sin hora de término */
  endsAt: string;
  color: DateColor | null;
  share: boolean;
}

/** La hora que aparece al quitar «Todo el día» */
const FIRST_TIME = { startsAt: '09:00', endsAt: '10:00' };

export const newDraft = (span: DateSpan): DateDraft => ({
  id: null,
  kind: 'partial',
  subjectId: null,
  day: span.day,
  title: '',
  note: '',
  allDay: span.startsAt === null,
  startsAt: span.startsAt ?? FIRST_TIME.startsAt,
  endsAt: span.startsAt === null ? FIRST_TIME.endsAt : (span.endsAt ?? ''),
  color: null,
  // Nunca viene marcada
  share: false,
});

export const draftOf = (date: CalendarDate): DateDraft => ({
  ...newDraft(date),
  id: date.id,
  kind: date.kind,
  subjectId: date.subjectId,
  title: date.title,
  note: date.note,
  color: date.color,
  share: sharedExam(date),
});

/** Una fecha guardada como se vuelve a mandar. Guardar cambia todos los campos, así que van todos */
export const inputOf = (date: CalendarDate): CalendarDateInput => ({
  id: date.id,
  kind: date.kind,
  subjectId: date.subjectId,
  day: date.day,
  title: date.title,
  note: date.note,
  startsAt: date.startsAt,
  endsAt: date.endsAt,
  color: date.color,
  share: sharedExam(date),
  acceptName: false,
});

export const draftInput = (draft: DateDraft, acceptName: boolean): CalendarDateInput => ({
  id: draft.id,
  kind: draft.kind,
  subjectId: draft.subjectId,
  day: draft.day,
  title: draft.title.trim(),
  note: draft.note.trim(),
  startsAt: draft.allDay ? null : draft.startsAt,
  endsAt: draft.allDay || draft.endsAt === '' ? null : draft.endsAt,
  color: draft.color,
  share: draft.share && isExamKind(draft.kind),
  acceptName,
});

export const draftSpan = (draft: DateDraft): DateSpan => {
  const { day, startsAt, endsAt } = draftInput(draft, false);
  return { day, startsAt: startsAt === '' ? null : startsAt, endsAt };
};

export const groupOf = (kind: CalendarDateKind): DateGroup => (isExamKind(kind) ? 'exam' : kind);

/** Cambia de grupo. Al volver a examen empieza en parcial. La casilla del instructor se quita, para que siempre la marque él */
export function withGroup(draft: DateDraft, group: DateGroup): DateDraft {
  if (groupOf(draft.kind) === group) return draft;
  const kind: CalendarDateKind = group === 'exam' ? ('partial' satisfies ExamKind) : group;
  return { ...draft, kind, share: false };
}

/** Cambia la hora de inicio y recorre la de término para que dure lo mismo */
export function withStart(draft: DateDraft, startsAt: string): DateDraft {
  if (startsAt === '' || draft.endsAt === '') return { ...draft, startsAt };
  const length =
    draft.startsAt === '' ? DEFAULT_MINUTES : minutesOf(draft.endsAt) - minutesOf(draft.startsAt);
  if (length <= 0) return { ...draft, startsAt };
  return { ...draft, startsAt, endsAt: clockOf(minutesOf(startsAt) + length) };
}

/** Si cerrarlo ahora perdería algo que escribió */
export function isDirty(draft: DateDraft, before: CalendarDate | null): boolean {
  if (before === null) {
    return draft.title.trim() !== '' || draft.note.trim() !== '' || draft.subjectId !== null;
  }
  return JSON.stringify(draft) !== JSON.stringify(draftOf(before));
}
