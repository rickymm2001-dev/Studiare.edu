import { describe, expect, it } from 'vitest';
import type { MyLesson, MySubject } from '@/data/catalog/myCourses';
import {
  blockOfLesson,
  continueLessonOf,
  courseProgress,
  endsVary,
  firstUnfinishedLesson,
  lessonIdsOf,
  subjectFirstEnd,
  subjectLastEnd,
  subjectLessons,
  withLocalProgress,
} from './myCoursesView';
import { IDS, myCourses } from './testFixtures';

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
    expect(firstUnfinishedLesson(subjects)?.id).toBe('b');
  });

  it('terminada es vista al 90 % o marcada a mano, el mismo umbral del temario', () => {
    const at = '2027-06-01T00:00:00Z';
    const marked: MyLesson = { ...lesson('b', at, 5), seenMarked: true };
    const subjects = [
      subject([[lesson('a', at, 90), marked, lesson('c', at, 89), lesson('d', at, null)]]),
    ];
    expect(firstUnfinishedLesson(subjects)?.id).toBe('c');
  });

  it('sin dato de avance cuenta como pendiente, y con todo visto no hay botón', () => {
    expect(
      firstUnfinishedLesson([subject([[lesson('a', '2027-06-01T00:00:00Z', null)]])])?.id,
    ).toBe('a');
    expect(
      firstUnfinishedLesson([subject([[lesson('a', '2027-06-01T00:00:00Z', 100)]])]),
    ).toBeNull();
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

  it('reparte lo visto entre todas las clases del curso, o entre las que tiene si no se sabe el total', () => {
    expect(courseProgress(subject, null)).toBe(25);
    expect(courseProgress(subject, 4)).toBe(13);
    // Un total menor a las clases que tiene no es de fiar
    expect(courseProgress(subject, 1)).toBe(25);
    expect(courseProgress({ ...subject, blocks: [] }, null)).toBe(0);
  });

  it('una clase marcada a mano cuenta completa en el anillo', () => {
    const marked = myCourses().subjects[0];
    if (!marked) throw new Error('fixture sin materia');
    const second = subjectLessons(marked)[1];
    if (second) second.seenMarked = true;
    // 50 de la primera y 100 de la segunda por la marca, entre dos clases
    expect(courseProgress(marked, null)).toBe(75);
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
