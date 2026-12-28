import { describe, expect, it } from 'vitest';
import type { MyCourses, MySubject } from '@/data/catalog/myCourses';
import { TWO_SUBJECTS, OTHER } from '@/features/catalog/testCatalog';
import { courseProgress } from '@/features/store/myCoursesView';
import { accessEntry, IDS, myCourses, NOW } from '@/features/store/testFixtures';
import {
  continueView,
  expiriesOf,
  soonestExpiry,
  flattenLessons,
  homeCourses,
  isSeen,
  latestWatchedLessonId,
  recommendedCourses,
} from './boardModel';

const subjectsOf = (courses: MyCourses): MySubject[] => courses.subjects;

describe('tablero del alumno, cuentas', () => {
  it('continúa con la primera clase sin terminar y dice a qué bloque y materia pertenece', () => {
    const view = continueView(subjectsOf(myCourses()));
    expect(view.kind).toBe('lesson');
    if (view.kind !== 'lesson') return;
    expect(view.lesson.id).toBe(IDS.lesson1);
    expect(view.block.id).toBe(IDS.block1);
    expect(view.subject.id).toBe(IDS.subject);
  });

  it('sin clases está vacío y con todo visto está terminado', () => {
    expect(continueView([]).kind).toBe('empty');
    const done = myCourses();
    for (const lesson of done.subjects[0]?.blocks[0]?.lessons ?? []) lesson.watchedPercent = 100;
    expect(continueView(done.subjects).kind).toBe('done');
    const hollow = myCourses();
    if (hollow.subjects[0]?.blocks[0]) hollow.subjects[0].blocks[0].lessons = [];
    expect(continueView(hollow.subjects).kind).toBe('empty');
  });

  describe('Continuar con la última clase abierta', () => {
    const lessonOf = (view: ReturnType<typeof continueView>) =>
      view.kind === 'lesson' ? view.lesson.id : view.kind;

    it('si la última abierta no está terminada, es la de Continuar aunque no sea la primera', () => {
      const view = continueView(subjectsOf(myCourses()), IDS.lesson2);
      expect(lessonOf(view)).toBe(IDS.lesson2);
      if (view.kind === 'lesson') expect(view.block.id).toBe(IDS.block1);
    });

    it('si ya la terminó sigue la siguiente sin terminar después de ella', () => {
      const data = myCourses();
      const lessons = data.subjects[0]?.blocks[0]?.lessons ?? [];
      if (lessons[0]) lessons[0].watchedPercent = 100;
      expect(lessonOf(continueView(data.subjects, IDS.lesson1))).toBe(IDS.lesson2);
    });

    it('si ya terminó y no queda ninguna después, vuelve a la primera sin terminar', () => {
      const data = myCourses();
      const lessons = data.subjects[0]?.blocks[0]?.lessons ?? [];
      if (lessons[1]) lessons[1].watchedPercent = 100;
      expect(lessonOf(continueView(data.subjects, IDS.lesson2))).toBe(IDS.lesson1);
    });

    it('con todo visto queda terminado', () => {
      const data = myCourses();
      for (const lesson of data.subjects[0]?.blocks[0]?.lessons ?? []) lesson.watchedPercent = 100;
      expect(continueView(data.subjects, IDS.lesson1).kind).toBe('done');
    });

    it('una clase que no es del alumno, o sin dato, deja el comportamiento de siempre', () => {
      expect(lessonOf(continueView(subjectsOf(myCourses()), 'otra-clase'))).toBe(IDS.lesson1);
      expect(lessonOf(continueView(subjectsOf(myCourses()), null))).toBe(IDS.lesson1);
      expect(lessonOf(continueView(subjectsOf(myCourses()), undefined))).toBe(IDS.lesson1);
    });
  });

  it('una clase terminada es la vista al 90 por ciento o la que el alumno marcó, igual que en el temario', () => {
    const [first] = myCourses().subjects[0]?.blocks[0]?.lessons ?? [];
    expect(first && isSeen(first)).toBe(false);
    expect(first && isSeen({ ...first, watchedPercent: 89.4 })).toBe(false);
    expect(first && isSeen({ ...first, watchedPercent: 89.6 })).toBe(true);
    expect(first && isSeen({ ...first, watchedPercent: 100 })).toBe(true);
    expect(first && isSeen({ ...first, watchedPercent: null })).toBe(false);
    expect(first && isSeen({ ...first, watchedPercent: null, seenMarked: true })).toBe(true);
  });

  it('una clase marcada a mano cuenta completa en el avance del curso y ya no es la de Continuar', () => {
    const data = myCourses();
    const lessons = data.subjects[0]?.blocks[0]?.lessons ?? [];
    if (lessons[0]) lessons[0].seenMarked = true;
    const view = continueView(data.subjects);
    expect(view.kind === 'lesson' ? view.lesson.id : view.kind).toBe(IDS.lesson2);
    // La primera cuenta 100 por la marca aunque solo lleve 50 de video, y la segunda cero
    expect(homeCourses(data.subjects, null)[0]).toMatchObject({ seen: 1, total: 2, percent: 50 });
  });

  describe('la última clase según el servidor', () => {
    const withDates = (first: string | null, second: string | null): MySubject[] => {
      const data = myCourses();
      const lessons = data.subjects[0]?.blocks[0]?.lessons ?? [];
      if (lessons[0]) lessons[0].lastWatchedAt = first;
      if (lessons[1]) lessons[1].lastWatchedAt = second;
      return data.subjects;
    };

    it('es la del aviso más reciente, y sin avisos no hay', () => {
      expect(latestWatchedLessonId(withDates(null, null))).toBeNull();
      expect(latestWatchedLessonId(subjectsOf(myCourses()))).toBeNull();
      expect(latestWatchedLessonId(withDates('2027-01-10T10:00:00Z', '2027-01-12T10:00:00Z'))).toBe(
        IDS.lesson2,
      );
      expect(latestWatchedLessonId(withDates('2027-01-13T10:00:00Z', 'no es fecha'))).toBe(
        IDS.lesson1,
      );
    });

    it('Continuar la usa cuando este dispositivo no recuerda la última clase abierta', () => {
      const subjects = withDates('2027-01-10T10:00:00Z', '2027-01-12T10:00:00Z');
      const view = continueView(subjects, null);
      expect(view.kind === 'lesson' ? view.lesson.id : view.kind).toBe(IDS.lesson2);
    });

    it('lo que recuerda este dispositivo manda sobre la fecha del servidor', () => {
      const subjects = withDates('2027-01-10T10:00:00Z', '2027-01-12T10:00:00Z');
      const view = continueView(subjects, IDS.lesson1);
      expect(view.kind === 'lesson' ? view.lesson.id : view.kind).toBe(IDS.lesson1);
    });
  });

  it('aplana las clases en orden con su marca de vista', () => {
    expect(flattenLessons(subjectsOf(myCourses()))).toEqual([
      { id: IDS.lesson1, title: 'Clase uno', blockId: IDS.block1, seen: false },
      { id: IDS.lesson2, title: 'Clase dos', blockId: IDS.block1, seen: false },
    ]);
  });

  it('da el vencimiento más próximo de cada materia con clases', () => {
    const rows = expiriesOf(subjectsOf(myCourses('2027-01-25T12:00:00Z')), NOW);
    expect(rows).toEqual([{ title: 'Materia de prueba', days: 10 }]);
    const hollow = myCourses();
    if (hollow.subjects[0]?.blocks[0]) hollow.subjects[0].blocks[0].lessons = [];
    expect(expiriesOf(hollow.subjects, NOW)).toEqual([]);
  });

  it('el aviso del Inicio toma el curso que vence primero, solo dentro del plazo', () => {
    const soon = subjectsOf(myCourses('2027-01-25T12:00:00Z'));
    expect(soonestExpiry(soon, NOW, 30)).toEqual({
      title: 'Materia de prueba',
      slug: 'materia-de-prueba',
      days: 10,
      others: 0,
    });
    // A 30 días exactos todavía avisa y a 31 ya no
    expect(soonestExpiry(subjectsOf(myCourses('2027-02-14T12:00:00Z')), NOW, 30)?.days).toBe(30);
    expect(soonestExpiry(subjectsOf(myCourses('2027-02-15T12:00:00Z')), NOW, 30)).toBeNull();
    expect(soonestExpiry(subjectsOf(myCourses()), NOW, 30)).toBeNull();
    expect(soonestExpiry([], NOW, 30)).toBeNull();
  });

  it('con varios cursos por vencer dice el primero y cuántos más hay, y un día pasado cuenta como hoy', () => {
    const [first] = subjectsOf(myCourses('2027-01-20T12:00:00Z'));
    const [second] = subjectsOf(myCourses('2027-01-15T06:00:00Z'));
    const [far] = subjectsOf(myCourses());
    if (!first || !second || !far) throw new Error('sin materias de prueba');
    const subjects = [
      first,
      { ...second, id: 'otra', slug: 'otra-materia', title: 'Otra materia' },
      { ...far, id: 'lejana', slug: 'lejana', title: 'Lejana' },
    ];
    expect(soonestExpiry(subjects, NOW, 30)).toEqual({
      title: 'Otra materia',
      slug: 'otra-materia',
      days: 0,
      others: 1,
    });
  });

  it('un curso con varias unidades es un solo renglón, con el mismo avance que en Mis cursos', () => {
    const base = myCourses();
    const subject = base.subjects[0];
    const third = subject?.blocks[0]?.lessons[1];
    if (!subject || !third) throw new Error('fixture');
    subject.blocks.push({
      id: IDS.block2,
      slug: 'bloque-dos',
      title: 'Bloque dos',
      position: 1,
      lessons: [{ ...third, id: IDS.lesson3, watchedPercent: 100 }],
    });
    const rows = homeCourses(base.subjects, null);
    // Antes salía un renglón por unidad. Ahora uno por curso, como la tarjeta de Mis cursos
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: IDS.subject,
      title: 'Materia de prueba',
      seen: 1,
      total: 3,
      percent: courseProgress(subject),
      // Sin catálogo no se sabe si tiene una parte, y no se dice
      partial: false,
      lessonId: IDS.lesson1,
    });
    // Con el catálogo el avance sigue siendo de las clases que tiene, y el renglón dice que es de lo comprado.
    // 50, 0 y 100 entre tres. Antes se repartía entre las seis publicadas y daba 25
    const totals = new Map([[IDS.subject, 6]]);
    expect(homeCourses(base.subjects, null, totals)[0]).toMatchObject({
      seen: 1,
      total: 3,
      percent: 50,
      partial: true,
    });
    expect(courseProgress(subject)).toBe(50);
    // Con todas las clases publicadas es el curso entero
    expect(homeCourses(base.subjects, null, new Map([[IDS.subject, 3]]))[0]).toMatchObject({
      percent: 50,
      partial: false,
    });
  });

  it('calcula el avance de cada curso y pone el actual primero', () => {
    const base = myCourses();
    const subject = base.subjects[0];
    if (!subject) throw new Error('fixture');
    base.subjects.push({
      id: 'otro',
      slug: 'otro',
      title: 'Otro',
      position: 1,
      blocks: [
        {
          id: 'unidad-otro',
          slug: 'unidad-otro',
          title: 'Unidad',
          position: 0,
          lessons: [
            {
              id: 'x',
              title: 'X',
              description: '',
              position: 0,
              durationSeconds: null,
              endsAt: '2027-12-09T12:00:00Z',
              watchedSeconds: 0,
              watchedPercent: 100,
            },
          ],
        },
      ],
    });
    // Un curso sin clases no sale
    base.subjects.push({ id: 'vacio', slug: 'vacio', title: 'Vacío', position: 2, blocks: [] });
    subject.blocks.push({ id: 'vacia', slug: 'vacia', title: 'Vacía', position: 2, lessons: [] });
    const rows = homeCourses(base.subjects, 'otro');
    expect(rows.map((row) => row.id)).toEqual(['otro', IDS.subject]);
    expect(rows[1]).toMatchObject({ seen: 0, total: 2, percent: 25, lessonId: IDS.lesson1 });
    expect(rows[0]).toMatchObject({ seen: 1, total: 1, percent: 100 });
  });

  describe('recomendados', () => {
    it('quita lo que ya tiene por clases o por acceso, y no ofrece lo que no se vende', () => {
      const own = myCourses();
      // Con la materia uno entera y su acceso, solo queda la otra materia
      const rows = recommendedCourses(
        TWO_SUBJECTS,
        subjectsOf(own),
        [accessEntry({ scope: 'subject' })],
        NOW,
      );
      expect(rows.map((course) => course.block.id)).toEqual([OTHER.block]);
    });

    it('pone primero las materias que ya estudia y respeta el tope', () => {
      const rows = recommendedCourses(TWO_SUBJECTS, [], [], NOW);
      expect(rows.map((course) => course.block.id)).toEqual([IDS.block1, OTHER.block]);
      const studying = myCourses();
      const first = studying.subjects[0];
      if (first) first.blocks = [];
      // Estudia la materia uno, pero sin bloques propios: lo suyo va antes
      expect(
        recommendedCourses(
          TWO_SUBJECTS,
          [{ ...(first as MySubject), id: OTHER.subject }],
          [],
          NOW,
        ).map((course) => course.block.id)[0],
      ).toBe(OTHER.block);
      expect(recommendedCourses(TWO_SUBJECTS, [], [], NOW, 1)).toHaveLength(1);
    });
  });
});
