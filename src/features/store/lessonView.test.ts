// La siguiente clase del temario a la que el alumno tiene acceso. La usa el botón que sale al final del video
import { describe, expect, it } from 'vitest';
import {
  nextOpenLesson,
  resolveLesson,
  type LessonSources,
  type SyllabusEntry,
} from './lessonView';
import { accessEntry, CATALOG, IDS, myCourses, NOW } from './testFixtures';

const entry = (id: string, patch: Partial<SyllabusEntry> = {}): SyllabusEntry => ({
  id,
  title: `Clase ${id}`,
  durationSeconds: 600,
  watchedPercent: null,
  seenMarked: false,
  current: false,
  locked: false,
  ...patch,
});

const sourcesWith = (...access: ReturnType<typeof accessEntry>[]): LessonSources => ({
  catalog: { ok: true, catalog: CATALOG },
  courses: { ok: true, courses: myCourses() },
  access: { ok: true, access },
});

describe('nextOpenLesson', () => {
  it('da la clase que sigue a la actual', () => {
    const syllabus = [entry('a'), entry('b', { current: true }), entry('c'), entry('d')];
    expect(nextOpenLesson(syllabus)).toEqual({ id: 'c', title: 'Clase c' });
  });

  it('se salta las clases con candado', () => {
    const syllabus = [
      entry('a', { current: true }),
      entry('b', { locked: true }),
      entry('c', { locked: true }),
      entry('d'),
    ];
    expect(nextOpenLesson(syllabus)).toEqual({ id: 'd', title: 'Clase d' });
  });

  it('no regresa a una clase anterior, aunque sea la única abierta', () => {
    const syllabus = [entry('a'), entry('b', { current: true }), entry('c', { locked: true })];
    expect(nextOpenLesson(syllabus)).toBeNull();
  });

  it('en la última clase, sin temario o sin clase actual no hay siguiente', () => {
    expect(nextOpenLesson([entry('a'), entry('b', { current: true })])).toBeNull();
    expect(nextOpenLesson([])).toBeNull();
    expect(nextOpenLesson([entry('a'), entry('b')])).toBeNull();
  });

  it('con el temario real, quien solo tiene dos clases no recibe la tercera', () => {
    const sources = sourcesWith();
    const first = resolveLesson(IDS.lesson1, sources, NOW);
    expect(first.kind).toBe('ready');
    if (first.kind !== 'ready') return;
    expect(nextOpenLesson(first.page.syllabus)).toEqual({ id: IDS.lesson2, title: 'Clase dos' });
    const second = resolveLesson(IDS.lesson2, sources, NOW);
    if (second.kind !== 'ready') throw new Error('la clase dos debería resolverse');
    // La tres existe en la vitrina, pero el alumno no la tiene
    expect(second.page.next).toEqual({ id: IDS.lesson3, title: 'Clase tres' });
    expect(nextOpenLesson(second.page.syllabus)).toBeNull();
  });

  it('con acceso a toda la materia sí ofrece la tercera', () => {
    const sources = sourcesWith(accessEntry());
    const second = resolveLesson(IDS.lesson2, sources, NOW);
    if (second.kind !== 'ready') throw new Error('la clase dos debería resolverse');
    expect(nextOpenLesson(second.page.syllabus)).toEqual({ id: IDS.lesson3, title: 'Clase tres' });
  });
});
