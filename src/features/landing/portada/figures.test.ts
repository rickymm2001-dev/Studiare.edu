// Las cifras de la portada. Las dos del equipo salen de la base que dio Ricardo y las del catálogo se cuentan
import { describe, expect, it } from 'vitest';
import { TWO_SUBJECTS } from '../../catalog/testCatalog';
import { catalogFigures, STUDENTS_BASE, TEACHING_SINCE, teachingYears } from './figures';

describe('años dando clase', () => {
  it('son cinco al abrir, el 4 de enero de 2027', () => {
    expect(teachingYears(new Date('2027-01-04T18:00:00Z'))).toBe(5);
    expect(TEACHING_SINCE).toBe('2022-01-01');
  });

  it('suben solos cada año, con el día de la Ciudad de México', () => {
    // Las 05:59 UTC del 1 de enero todavía son el 31 de diciembre en México
    expect(teachingYears(new Date('2028-01-01T05:59:00Z'))).toBe(5);
    expect(teachingYears(new Date('2028-01-01T06:01:00Z'))).toBe(6);
  });

  it('cuenta años cumplidos y nunca da negativo', () => {
    const now = new Date('2027-06-15T18:00:00Z');
    expect(teachingYears(now, '2022-06-16')).toBe(4);
    expect(teachingYears(now, '2022-06-15')).toBe(5);
    expect(teachingYears(now, '2030-01-01')).toBe(0);
  });
});

describe('las demás cifras', () => {
  it('los alumnos parten de 800', () => {
    expect(STUDENTS_BASE).toBe(800);
  });

  it('las clases, unidades y materias se cuentan de lo publicado', () => {
    const units = TWO_SUBJECTS.subjects.flatMap((subject) => subject.blocks);
    expect(catalogFigures(TWO_SUBJECTS)).toEqual({
      subjects: 2,
      units: units.length,
      lessons: units.flatMap((unit) => unit.lessons).length,
    });
  });

  it('sin catálogo o sin clases no hay cifra, para no anunciar un cero', () => {
    expect(catalogFigures(null)).toBeNull();
    expect(catalogFigures({ subjects: [] })).toBeNull();
  });
});
