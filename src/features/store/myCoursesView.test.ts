import { describe, expect, it } from 'vitest';
import type { ExpiredAccess, MyLesson, MySubject } from '@/data/catalog/myCourses';
import type { QuizGradeItem } from '@/data/catalog/quizzes';
import {
  blockOfLesson,
  catalogLessonTotals,
  continueLessonOf,
  courseProgress,
  endsVary,
  examUnitOf,
  expiredRows,
  nextLessonToWatch,
  lessonIdsOf,
  lessonQuizCell,
  lessonRows,
  shownPercent,
  ownsWholeUnit,
  progressScope,
  subjectFirstEnd,
  subjectLastEnd,
  subjectLessons,
  unitIdsOf,
  withLocalProgress,
} from './myCoursesView';
import { CATALOG, IDS, myCourses } from './testFixtures';

const lesson = (id: string, endsAt: string, watchedPercent: number | null): MyLesson => ({
  id,
  title: id,
  description: '',
  position: 1,
  durationSeconds: 60,
  endsAt,
  watchedSeconds: 0,
  watchedPercent,
});

const subject = (lessonsByBlock: MyLesson[][]): MySubject => ({
  id: 's',
  slug: 's',
  title: 'Materia',
  position: 1,
  blocks: lessonsByBlock.map((lessons, index) => ({
    id: `b${String(index)}`,
    slug: `b${String(index)}`,
    title: `Bloque ${String(index)}`,
    position: index,
    lessons,
  })),
});

describe('vencimiento de una materia', () => {
  const mixed = subject([
    [lesson('a', '2027-06-01T00:00:00Z', 10)],
    [lesson('b', '2027-03-01T00:00:00Z', 10), lesson('c', '2028-01-01T00:00:00Z', 10)],
  ]);

  it('muestra el vencimiento más próximo y no el más lejano', () => {
    expect(subjectFirstEnd(mixed)).toBe('2027-03-01T00:00:00Z');
    expect(subjectLastEnd(mixed)).toBe('2028-01-01T00:00:00Z');
    expect(endsVary(mixed)).toBe(true);
  });

  it('con una sola fecha no hay variación', () => {
    const same = subject([[lesson('a', '2027-06-01T00:00:00Z', 0)]]);
    expect(subjectFirstEnd(same)).toBe(subjectLastEnd(same));
    expect(endsVary(same)).toBe(false);
  });
});

describe('Continuar donde te quedaste', () => {
  it('lleva a la primera clase sin terminar', () => {
    const subjects = [
      subject([
        [lesson('a', '2027-06-01T00:00:00Z', 100), lesson('b', '2027-06-01T00:00:00Z', 40)],
      ]),
    ];
    expect(nextLessonToWatch(subjects)?.id).toBe('b');
  });

  it('prefiere la que lleva a medias sobre una sin empezar que va antes, y entre varias la más reciente', () => {
    const at = '2027-06-01T00:00:00Z';
    const older: MyLesson = { ...lesson('b', at, 50), lastWatchedAt: '2027-01-02T00:00:00Z' };
    const recent: MyLesson = { ...lesson('c', at, 20), lastWatchedAt: '2027-01-05T00:00:00Z' };
    const one = subject([[lesson('a', at, 0), older]]);
    expect(nextLessonToWatch([one])?.id).toBe('b');
    expect(continueLessonOf(one)?.id).toBe('b');
    expect(nextLessonToWatch([subject([[lesson('a', at, 0), older], [recent]])])?.id).toBe('c');
  });

  it('terminada es vista al 90 % o marcada a mano, el mismo umbral del temario', () => {
    const at = '2027-06-01T00:00:00Z';
    const marked: MyLesson = { ...lesson('b', at, 5), seenMarked: true };
    const subjects = [
      subject([[lesson('a', at, 90), marked, lesson('c', at, 89), lesson('d', at, null)]]),
    ];
    expect(nextLessonToWatch(subjects)?.id).toBe('c');
  });

  it('sin dato de avance cuenta como pendiente, y con todo visto no hay botón', () => {
    expect(nextLessonToWatch([subject([[lesson('a', '2027-06-01T00:00:00Z', null)]])])?.id).toBe(
      'a',
    );
    expect(nextLessonToWatch([subject([[lesson('a', '2027-06-01T00:00:00Z', 100)]])])).toBeNull();
  });
});

describe('avance del servidor completado con lo de este dispositivo', () => {
  const at = '2027-06-01T00:00:00Z';
  const subjects = [subject([[lesson('a', at, 30), lesson('b', at, null), lesson('c', at, 70)]])];
  const percents = (list: readonly MySubject[]) =>
    list.flatMap((item) => subjectLessons(item)).map((item) => item.watchedPercent);

  it('sin nada local devuelve las mismas materias', () => {
    expect(withLocalProgress(subjects, new Map())).toBe(subjects);
    expect(withLocalProgress(subjects, new Map([['otra', 80]]))).toBe(subjects);
  });

  it('lo local entra donde el servidor tiene menos o no sabe, y nunca baja lo del servidor', () => {
    const local = new Map([
      ['a', 55],
      ['b', 20],
      ['c', 10],
    ]);
    const merged = withLocalProgress(subjects, local);
    expect(percents(merged)).toEqual([55, 20, 70]);
    // Lo recibido no se toca
    expect(percents(subjects)).toEqual([30, null, 70]);
  });

  it('da los ids de todas las clases en su orden', () => {
    expect(lessonIdsOf(subjects)).toEqual(['a', 'b', 'c']);
    expect(lessonIdsOf([])).toEqual([]);
  });
});

describe('avance del curso en la tarjeta de Mis cursos (lámina 10)', () => {
  const subject = myCourses().subjects[0];
  if (!subject) throw new Error('fixture sin materia');

  it('reparte lo visto entre las clases que tiene, así quien compra una unidad también llega al 100 %', () => {
    // 50 de la primera y nada de la segunda, entre las dos que tiene
    expect(courseProgress(subject)).toBe(25);
    expect(courseProgress({ ...subject, blocks: [] })).toBe(0);
    const done = myCourses().subjects[0];
    if (!done) throw new Error('fixture sin materia');
    for (const lesson of subjectLessons(done)) lesson.watchedPercent = 100;
    expect(courseProgress(done)).toBe(100);
  });

  it('dice si el avance es del curso entero o de lo comprado', () => {
    // Tiene dos clases. Con dos publicadas es el curso entero
    expect(progressScope(subject, 2)).toBe('course');
    // Con cuatro publicadas tiene una parte
    expect(progressScope(subject, 4)).toBe('owned');
    // Un total menor a las que tiene no es de fiar, y se toma como el curso entero
    expect(progressScope(subject, 1)).toBe('course');
    // Sin catálogo no se sabe, y lo seguro es que es de lo comprado
    expect(progressScope(subject, null)).toBe('owned');
  });

  it('una clase marcada a mano cuenta completa en el anillo', () => {
    const marked = myCourses().subjects[0];
    if (!marked) throw new Error('fixture sin materia');
    const second = subjectLessons(marked)[1];
    if (second) second.seenMarked = true;
    // 50 de la primera y 100 de la segunda por la marca, entre dos clases
    expect(courseProgress(marked)).toBe(75);
  });

  it('continúa en la primera clase sin terminar y, si ya las vio todas, en la primera', () => {
    expect(continueLessonOf(subject)?.id).toBe(IDS.lesson1);
    const done = myCourses().subjects[0];
    if (!done) throw new Error('fixture sin materia');
    for (const lesson of subjectLessons(done)) lesson.watchedPercent = 100;
    expect(continueLessonOf(done)?.id).toBe(IDS.lesson1);
    expect(blockOfLesson(done, IDS.lesson2)?.id).toBe(IDS.block1);
    expect(blockOfLesson(done, 'otra')).toBeNull();
  });
});

describe('expiredRows', () => {
  const entry = (over: Partial<ExpiredAccess> = {}): ExpiredAccess => ({
    scope: 'subject',
    subjectId: IDS.subject,
    subjectSlug: 'materia-de-prueba',
    subjectTitle: 'Materia de prueba',
    blockId: null,
    blockTitle: null,
    lessonId: null,
    lessonTitle: null,
    endedAt: '2026-11-01T06:00:00Z',
    state: 'expired',
    listed: true,
    ...over,
  });
  const lessonEntry = (over: Partial<ExpiredAccess> = {}) =>
    entry({
      scope: 'lesson',
      blockId: IDS.block1,
      blockTitle: 'Bloque uno',
      lessonId: IDS.lesson1,
      lessonTitle: 'Clase uno',
      ...over,
    });
  const unitEntry = (over: Partial<ExpiredAccess> = {}) =>
    entry({ scope: 'block', blockId: IDS.block1, blockTitle: 'Bloque uno', ...over });

  it('dice si era un curso, una unidad o una clase, con su título y su curso', () => {
    const rows = expiredRows([
      entry({ subjectId: 'otro', subjectSlug: 'otro-curso', subjectTitle: 'Otro curso' }),
      unitEntry({ endedAt: '2026-10-01T06:00:00Z', subjectId: 'b', subjectSlug: 'b' }),
      lessonEntry({ endedAt: '2026-09-01T06:00:00Z', subjectId: 'c', subjectSlug: 'c' }),
    ]);
    expect(rows.map((row) => [row.kind, row.title, row.courseSlug])).toEqual([
      ['course', 'Otro curso', 'otro-curso'],
      ['unit', 'Bloque uno', 'b'],
      ['lesson', 'Clase uno', 'c'],
    ]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(3);
  });

  it('ordena por lo más reciente primero', () => {
    const rows = expiredRows([
      lessonEntry({ endedAt: '2026-09-01T06:00:00Z' }),
      lessonEntry({
        lessonId: IDS.lesson2,
        lessonTitle: 'Clase dos',
        endedAt: '2026-12-01T06:00:00Z',
      }),
    ]);
    expect(rows.map((row) => row.title)).toEqual(['Clase dos', 'Clase uno']);
  });

  it('solo lo que venció por su fecha y sigue a la venta se ofrece para volver a comprar', () => {
    const [expired, refunded, revoked, unlisted] = expiredRows([
      entry({ subjectId: 'a', endedAt: '2026-12-04T06:00:00Z' }),
      entry({ subjectId: 'b', endedAt: '2026-12-03T06:00:00Z', state: 'refunded' }),
      entry({ subjectId: 'c', endedAt: '2026-12-02T06:00:00Z', state: 'revoked' }),
      entry({ subjectId: 'd', endedAt: '2026-12-01T06:00:00Z', listed: false }),
    ]);
    expect(expired).toMatchObject({ state: 'expired', canRebuy: true });
    expect(refunded).toMatchObject({ state: 'refunded', canRebuy: false });
    expect(revoked).toMatchObject({ state: 'revoked', canRebuy: false });
    expect(unlisted).toMatchObject({ state: 'expired', listed: false, canRebuy: false });
  });

  it('la clase o la unidad no sale aparte si su curso completo venció igual o después', () => {
    const rows = expiredRows([
      entry(),
      unitEntry({ endedAt: '2026-10-01T06:00:00Z' }),
      lessonEntry({ endedAt: '2026-11-01T06:00:00Z' }),
    ]);
    expect(rows.map((row) => row.kind)).toEqual(['course']);
    // La clase de una unidad vencida tampoco, pero la de otra unidad sí
    expect(
      expiredRows([
        unitEntry(),
        lessonEntry({ endedAt: '2026-10-01T06:00:00Z' }),
        lessonEntry({
          blockId: IDS.block2,
          lessonId: IDS.lesson3,
          lessonTitle: 'Clase tres',
          endedAt: '2026-10-01T06:00:00Z',
        }),
      ]).map((row) => row.title),
    ).toEqual(['Bloque uno', 'Clase tres']);
  });

  it('una clase que terminó después que su curso, o de otra forma, sí sale aparte', () => {
    expect(
      expiredRows([entry(), lessonEntry({ endedAt: '2026-12-01T06:00:00Z' })]).map(
        (row) => row.kind,
      ),
    ).toEqual(['lesson', 'course']);
    // Un curso devuelto no esconde una clase que venció por su fecha, que sí se puede volver a comprar
    const rows = expiredRows([
      entry({ state: 'refunded' }),
      lessonEntry({ endedAt: '2026-10-01T06:00:00Z' }),
    ]);
    expect(rows.map((row) => [row.kind, row.state, row.canRebuy])).toEqual([
      ['course', 'refunded', false],
      ['lesson', 'expired', true],
    ]);
    // Y un curso vencido sí esconde una clase devuelta antes, porque el curso ya cuenta lo último que pasó
    expect(
      expiredRows([entry(), lessonEntry({ state: 'refunded', endedAt: '2026-10-01T06:00:00Z' })]),
    ).toHaveLength(1);
  });
});

describe('la unidad completa y el simulador de parcial', () => {
  const owned = () => {
    const mine = myCourses().subjects[0];
    if (!mine) throw new Error('fixture sin curso');
    return mine;
  };
  const withThird = () => {
    const mine = owned();
    const unit = mine.blocks[0];
    const second = unit?.lessons[1];
    if (!unit || !second) throw new Error('fixture sin clases');
    unit.lessons.push({ ...second, id: IDS.lesson3, position: 2 });
    return mine;
  };

  it('cuenta las clases publicadas de cada curso del catálogo', () => {
    expect(catalogLessonTotals(CATALOG).get(IDS.subject)).toBe(3);
    expect(catalogLessonTotals(null).size).toBe(0);
  });

  it('la unidad está completa solo si el alumno tiene todas sus clases del catálogo', () => {
    const partial = owned().blocks[0];
    const whole = withThird().blocks[0];
    if (!partial || !whole) throw new Error('fixture sin unidad');
    expect(ownsWholeUnit(partial, CATALOG)).toBe(false);
    expect(ownsWholeUnit(whole, CATALOG)).toBe(true);
    // Sin catálogo no se puede saber, y no se supone que sí
    expect(ownsWholeUnit(whole, null)).toBe(false);
    // Una unidad que el catálogo no lista, o que lista sin clases, tampoco cuenta
    expect(ownsWholeUnit({ ...whole, id: IDS.block2 }, CATALOG)).toBe(false);
    expect(ownsWholeUnit({ ...whole, id: 'otra' }, CATALOG)).toBe(false);
  });

  it('el simulador se ofrece de una unidad completa, o de ninguna', () => {
    expect(examUnitOf(owned(), CATALOG)).toBeNull();
    expect(examUnitOf(withThird(), CATALOG)?.id).toBe(IDS.block1);
    expect(examUnitOf(withThird(), null)).toBeNull();
  });
});

describe('la tabla Tus clases', () => {
  const END = '2027-06-01T00:00:00Z';

  it('van primero las que lleva a medias, la más reciente arriba, y al final las terminadas', () => {
    const course = subject([
      [
        lesson('terminada', END, 95),
        lesson('nueva', END, null),
        { ...lesson('vieja', END, 30), lastWatchedAt: '2027-01-01T00:00:00Z' },
        { ...lesson('reciente', END, 10), lastWatchedAt: '2027-01-09T00:00:00Z' },
        { ...lesson('marcada', END, null), seenMarked: true },
        lesson('nueva-dos', END, 0),
      ],
    ]);
    expect(lessonRows([course]).map((row) => row.lesson.id)).toEqual([
      'reciente',
      'vieja',
      'nueva',
      'nueva-dos',
      'terminada',
      'marcada',
    ]);
  });

  it('el porcentaje visto de una clase empezada nunca dice cero', () => {
    const at = (percent: number) => shownPercent(lesson('a', END, percent));
    expect([at(0.3), at(49.6), at(80)]).toEqual([1, 50, 80]);
  });

  it('solo pide las unidades donde tiene clases', () => {
    expect(unitIdsOf([subject([[lesson('a', END, 0)], []])])).toEqual(['b0']);
  });

  const quiz = (patch: Partial<QuizGradeItem> = {}): QuizGradeItem => ({
    id: 'q',
    title: 'Cuestionario',
    scope: 'lesson',
    lessonId: 'a',
    lessonTitle: 'a',
    questionCount: 3,
    timeLimitSeconds: null,
    canOpen: true,
    attemptCount: 0,
    bestScore: null,
    lastScore: null,
    lastAt: null,
    attempts: [],
    ...patch,
  });
  const cell = (quizzes: QuizGradeItem[] | null) =>
    lessonQuizCell(new Map([['b', quizzes]]), 'b', 'a');

  it('distingue lo que no hay de lo que no se pudo leer', () => {
    expect(lessonQuizCell(null, 'b', 'a')).toEqual({ kind: 'loading' });
    expect(cell(null)).toEqual({ kind: 'unknown' });
    expect(cell([])).toEqual({ kind: 'none' });
    expect(cell([quiz({ lessonId: 'otra' })])).toEqual({ kind: 'none' });
    // El de toda la unidad no es de esta clase
    expect(cell([quiz({ scope: 'block', lessonId: null })])).toEqual({ kind: 'none' });
  });

  it('uno cerrado sin contestar no se ofrece ni se niega, y si ya lo contestó manda su resultado', () => {
    const closed = quiz({ id: 'cerrado', canOpen: false });
    expect(cell([closed])).toEqual({ kind: 'closed' });
    expect(cell([closed, quiz()])).toMatchObject({ kind: 'pending', quizId: 'q' });
    expect(cell([quiz({ canOpen: false, attemptCount: 1, bestScore: 80 })])).toEqual({
      kind: 'best',
      score: 80,
    });
    // El cerrado de otra clase o de la unidad no cuenta para esta
    expect(cell([quiz({ canOpen: false, lessonId: 'otra' })])).toEqual({ kind: 'none' });
  });

  it('ofrece el que falta, y si ya los contestó dice su mejor resultado o cuántos son', () => {
    const taken = quiz({ id: 'hecho', attemptCount: 2, bestScore: 74.6 });
    expect(cell([taken, quiz()])).toEqual({ kind: 'pending', quizId: 'q', title: 'Cuestionario' });
    expect(cell([taken])).toEqual({ kind: 'best', score: 75 });
    expect(cell([quiz({ attemptCount: 1 })])).toEqual({ kind: 'best', score: null });
    expect(cell([taken, quiz({ attemptCount: 1 })])).toEqual({ kind: 'several', count: 2 });
  });
});
