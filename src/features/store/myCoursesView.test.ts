import { describe, expect, it } from 'vitest';
import type { MyLesson, MySubject } from '@/data/catalog/myCourses';
import { endsVary, firstUnfinishedLesson, subjectFirstEnd, subjectLastEnd } from './myCoursesView';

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
  it('lleva a la primera clase con avance menor a 100 %', () => {
    const subjects = [
      subject([
        [lesson('a', '2027-06-01T00:00:00Z', 100), lesson('b', '2027-06-01T00:00:00Z', 40)],
      ]),
    ];
    expect(firstUnfinishedLesson(subjects)?.id).toBe('b');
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
