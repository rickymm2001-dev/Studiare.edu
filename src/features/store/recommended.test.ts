// Recomendados para ti, en Mis cursos. Lo que ya tiene no se ofrece, y lo de sus materias va antes
import { describe, expect, it } from 'vitest';
import type { MySubject } from '@/data/catalog/myCourses';
import { OTHER, TWO_SUBJECTS } from '@/features/catalog/testCatalog';
import { recommendedCourses } from './recommended';
import { accessEntry, IDS, myCourses, NOW } from './testFixtures';

describe('recomendados', () => {
  it('quita lo que ya tiene por clases o por acceso, y no ofrece lo que no se vende', () => {
    const own = myCourses();
    // Con la materia uno entera y su acceso, solo queda la otra materia
    const rows = recommendedCourses(
      TWO_SUBJECTS,
      own.subjects,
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
