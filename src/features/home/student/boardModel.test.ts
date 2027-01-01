import { describe, expect, it } from 'vitest';
import type { MyCourses, MySubject } from '@/data/catalog/myCourses';
import type { CalendarDate } from '@/data/catalog/studentDates';
import { DATE_COLORS } from '@/data/schemas/studentDates';
import { COLOR_TONES } from '@/features/calendar/dateMarks';
import { NEUTRAL_TONE, subjectTone } from '@/ui/tones';
import { IDS, myCourses, NOW } from '@/features/store/testFixtures';
import {
  continueView,
  countSubjects,
  homeClasses,
  homeDates,
  isSeen,
  latestWatchedLessonId,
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

  it('una clase marcada a mano ya no es la de Continuar', () => {
    const data = myCourses();
    const lessons = data.subjects[0]?.blocks[0]?.lessons ?? [];
    if (lessons[0]) lessons[0].seenMarked = true;
    const view = continueView(data.subjects);
    expect(view.kind === 'lesson' ? view.lesson.id : view.kind).toBe(IDS.lesson2);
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

  describe('Tus clases', () => {
    const second = (percent: number | null): MySubject => {
      const [base] = subjectsOf(myCourses());
      const block = base?.blocks[0];
      const lesson = block?.lessons[0];
      if (!base || !block || !lesson) throw new Error('fixture');
      return {
        ...base,
        id: 'otra',
        slug: 'otra',
        title: 'Otra materia',
        blocks: [
          { ...block, id: 'b2', lessons: [{ ...lesson, id: 'l2', watchedPercent: percent }] },
        ],
      };
    };

    it('es una por curso, primero la de Continuar, y dice cuál sigue en ese curso', () => {
      const rows = homeClasses([...subjectsOf(myCourses()), second(null)]);
      expect(rows.map((row) => [row.subject.title, row.lesson.id, row.after?.id])).toEqual([
        ['Materia de prueba', IDS.lesson1, IDS.lesson2],
        ['Otra materia', 'l2', undefined],
      ]);
      // La última que abrió manda, aunque sea del segundo curso
      expect(homeClasses([...subjectsOf(myCourses()), second(null)], 'l2')[0]?.lesson.id).toBe(
        'l2',
      );
    });

    it('no pasa del tope, y un curso terminado no sale', () => {
      const third = { ...second(null), id: 'tercera' };
      expect(homeClasses([...subjectsOf(myCourses()), second(null), third])).toHaveLength(2);
      expect(
        homeClasses([...subjectsOf(myCourses()), second(100)]).map((row) => row.subject.id),
      ).toEqual([IDS.subject]);
      expect(homeClasses([second(100)])).toEqual([]);
      expect(homeClasses([])).toEqual([]);
    });
  });

  describe('Tus fechas importantes', () => {
    const own = (patch: Partial<CalendarDate>): CalendarDate => ({
      id: 'a',
      kind: 'partial',
      subjectId: IDS.subject,
      subjectTitle: 'Bioquímica',
      day: '2027-01-20',
      title: '',
      note: '',
      startsAt: null,
      endsAt: null,
      color: null,
      isPrivate: true,
      doneAt: null,
      ...patch,
    });
    const today = '2027-01-15';

    it('junta lo que anotó el alumno con el vencimiento de cada curso, por día', () => {
      const rows = homeDates(
        [own({ id: 'b', day: '2027-02-03', note: 'Temas 1 a 4' }), own({})],
        subjectsOf(myCourses('2027-01-25T18:00:00Z')),
        today,
        NOW,
      );
      expect(rows.map((row) => [row.kind, row.day, row.days, row.title, row.note])).toEqual([
        ['own', '2027-01-20', 5, 'Parcial de Bioquímica', null],
        ['expiry', '2027-01-25', 10, 'Materia de prueba', null],
        ['own', '2027-02-03', 19, 'Parcial de Bioquímica', 'Temas 1 a 4'],
      ]);
      expect(rows[1]?.slug).toBe('materia-de-prueba');
    });

    it('un pendiente sale con lo que hay que hacer y se va al marcarlo hecho, y un título propio manda', () => {
      const pending = own({ id: 'p', kind: 'pending', subjectId: null, subjectTitle: null });
      const rows = homeDates(
        [
          own({ id: 'titulo', title: ' Parcial de histología ' }),
          { ...pending, day: '2027-01-21', title: 'Entregar práctica' },
          { ...pending, id: 'hecho', title: 'Ya hecho', doneAt: '2027-01-14T18:00:00Z' },
        ],
        [],
        today,
        NOW,
      );
      expect(rows.map((row) => [row.id, row.title, row.exam])).toEqual([
        ['titulo', 'Parcial de histología', true],
        ['p', 'Entregar práctica', false],
      ]);
    });

    it('solo los exámenes cuentan como examen, y ni otra fecha ni un vencimiento lo son', () => {
      const kinds = ['partial', 'ordinary', 'extraordinary', 'other'] as const;
      const rows = homeDates(
        kinds.map((kind, n) => own({ id: kind, kind, day: `2027-01-2${String(n)}` })),
        subjectsOf(myCourses('2027-01-25T18:00:00Z')),
        today,
        NOW,
      );
      expect(rows.map((row) => [row.id, row.exam])).toEqual([
        ['partial', true],
        ['ordinary', true],
        ['extraordinary', true],
        ['other', false],
        [`vence-${IDS.subject}`, false],
      ]);
    });

    it('el tono es el de su curso, el de su id si no lo tiene, y grafito sin materia', () => {
      const rows = homeDates(
        [
          own({ id: 'suya' }),
          own({ id: 'ajena', subjectId: 'materia-ajena', day: '2027-01-21' }),
          own({ id: 'ninguna', subjectId: null, day: '2027-01-22' }),
        ],
        subjectsOf(myCourses('2027-01-25T18:00:00Z')),
        today,
        NOW,
      );
      const course = subjectTone('materia-de-prueba');
      expect(rows.map((row) => row.tone)).toEqual([
        course,
        subjectTone('materia-ajena'),
        NEUTRAL_TONE,
        course,
      ]);
    });

    it('el color que le puso en el Calendario manda sobre el de la materia', () => {
      const rows = homeDates(
        DATE_COLORS.map((color, n) => own({ id: color, color, day: `2027-01-2${String(n)}` })),
        [],
        today,
        NOW,
        6,
      );
      expect(rows.map((row) => row.tone)).toEqual(DATE_COLORS.map((color) => COLOR_TONES[color]));
    });

    it('el mismo día va primero el examen y luego por hora, y cada una dice la suya', () => {
      const day = '2027-01-20';
      const rows = homeDates(
        [
          own({ id: 'tarde', kind: 'other', day, startsAt: '16:00', endsAt: null }),
          own({ id: 'temprano', kind: 'pending', day, startsAt: '09:00', endsAt: '11:00' }),
          own({ id: 'todo', kind: 'pending', day, title: 'Comprar bata' }),
          own({ id: 'examen', day, startsAt: '18:00', endsAt: '19:00' }),
        ],
        [],
        today,
        NOW,
      );
      expect(rows.map((row) => [row.id, row.time, row.pending, row.named])).toEqual([
        ['examen', '6 a 7\u00a0p.\u00a0m.', false, false],
        ['todo', null, true, true],
        ['temprano', '9 a 11\u00a0a.\u00a0m.', true, false],
        ['tarde', '4\u00a0p.\u00a0m.', false, false],
      ]);
    });

    it('con muchos pendientes antes, el próximo examen y el acceso por vencer no se quedan fuera', () => {
      const pendings = Array.from({ length: 8 }, (_, n) =>
        own({ id: `p${String(n)}`, kind: 'pending', day: '2027-01-16' }),
      );
      const rows = homeDates(
        [...pendings, own({ id: 'examen', day: '2027-01-22' })],
        subjectsOf(myCourses('2027-01-25T18:00:00Z')),
        today,
        NOW,
      );
      expect(rows.map((row) => row.id)).toEqual([
        'p0',
        'p1',
        'p2',
        'examen',
        `vence-${IDS.subject}`,
      ]);
    });

    it('lo que ya pasó no sale, lo de hoy sí, y no pasa de cinco', () => {
      const past = subjectsOf(myCourses('2027-01-10T12:00:00Z'));
      expect(homeDates([own({ day: '2027-01-14' })], past, today, NOW)).toEqual([]);
      expect(homeDates([own({ day: today })], [], today, NOW)[0]?.days).toBe(0);
      const many = Array.from({ length: 8 }, (_, n) =>
        own({ id: String(n), day: `2027-02-0${String(n + 1)}` }),
      );
      expect(homeDates(many, [], today, NOW)).toHaveLength(5);
    });
  });

  it('cuenta las asignaturas distintas de los apuntes, sin los que no tienen', () => {
    expect(
      countSubjects([
        { subject: { kind: 'free', name: 'Anatomía' } },
        { subject: { kind: 'free', name: 'anatomía ' } },
        { subject: { kind: 'free', name: 'Bioquímica' } },
        { subject: null },
        {},
      ]),
    ).toBe(2);
  });
});
