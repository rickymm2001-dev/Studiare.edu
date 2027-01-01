// El borrador de una fecha, de ida y vuelta
import { describe, expect, it } from 'vitest';
import type { CalendarDate } from '@/data/catalog/studentDates';
import {
  draftInput,
  draftOf,
  draftSpan,
  inputOf,
  isDirty,
  newDraft,
  withGroup,
  withStart,
} from './dateDraft';

const ALL_DAY = { day: '2027-01-22', startsAt: null, endsAt: null };
const EXAM: CalendarDate = {
  id: 'a',
  kind: 'ordinary',
  subjectId: 'bio',
  subjectTitle: 'Bioquímica',
  day: '2027-01-22',
  title: 'Ordinario de bioquímica',
  note: 'Temas 1 a 4',
  startsAt: '09:00',
  endsAt: '11:00',
  color: 'sky',
  isPrivate: false,
  doneAt: null,
};

describe('el borrador de una fecha', () => {
  it('una nueva es un parcial sin materia, de todo el día y solo para el alumno', () => {
    const draft = newDraft(ALL_DAY);
    expect(draft).toMatchObject({ id: null, kind: 'partial', allDay: true, share: false });
    expect(draftInput(draft, false)).toMatchObject({ startsAt: null, endsAt: null, share: false });
  });

  it('abrir y guardar sin tocar nada manda lo mismo que ya estaba', () => {
    expect(draftInput(draftOf(EXAM), false)).toEqual(inputOf(EXAM));
    expect(isDirty(draftOf(EXAM), draftOf(EXAM))).toBe(false);
    expect(isDirty({ ...draftOf(EXAM), note: '' }, draftOf(EXAM))).toBe(true);
  });

  it('una nueva que se abrió y no se tocó se cierra sin preguntar', () => {
    const start = newDraft(ALL_DAY);
    expect(isDirty(start, start)).toBe(false);
    // Un espacio no es algo escrito, y quitar y poner «Todo el día» la deja como estaba
    expect(isDirty({ ...start, title: ' ' }, start)).toBe(false);
    expect(isDirty(withStart(start, '12:00'), start)).toBe(false);
  });

  it.each([
    ['el título', { title: 'Leer' }],
    ['el tipo', { kind: 'pending' }],
    ['el día', { day: '2027-01-25' }],
    ['la hora', { allDay: false }],
    ['el color', { color: 'sky' }],
    ['la casilla del instructor', { share: true }],
  ] as const)('una nueva con %s cambiado avisa antes de perderse', (_what, patch) => {
    const start = newDraft(ALL_DAY);
    expect(isDirty({ ...start, ...patch }, start)).toBe(true);
  });

  it('al dejar de ser examen se quita la casilla del instructor, y al volver sigue quitada', () => {
    const pending = withGroup(draftOf(EXAM), 'pending');
    expect(pending).toMatchObject({ kind: 'pending', share: false });
    expect(withGroup(pending, 'exam')).toMatchObject({ kind: 'partial', share: false });
    // Elegir lo que ya estaba no cambia el tipo de examen ni la casilla
    expect(withGroup(draftOf(EXAM), 'exam')).toMatchObject({ kind: 'ordinary', share: true });
  });

  it('cambiar la hora de inicio recorre la de término', () => {
    expect(withStart(draftOf(EXAM), '12:30')).toMatchObject({
      startsAt: '12:30',
      endsAt: '14:30',
    });
    expect(withStart({ ...draftOf(EXAM), endsAt: '' }, '12:30').endsAt).toBe('');
    expect(withStart(draftOf(EXAM), '')).toMatchObject({ startsAt: '', endsAt: '11:00' });
  });

  it('todo el día no lleva horas aunque el formulario las recuerde', () => {
    const draft = { ...draftOf(EXAM), allDay: true };
    expect(draftSpan(draft)).toEqual(ALL_DAY);
    expect(draftSpan(draftOf(EXAM))).toEqual({
      day: '2027-01-22',
      startsAt: '09:00',
      endsAt: '11:00',
    });
  });
});
