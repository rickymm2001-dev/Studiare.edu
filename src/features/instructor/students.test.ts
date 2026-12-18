// La lista de Mis alumnos ya leída. Alias repetidos, búsqueda y CSV. Los alumnos son de relleno
import { describe, expect, it } from 'vitest';
import type { StudentRow } from '@/data/instructor/instructorApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { labelStudents, searchStudents, studentsCsv } from './students';

const copy = panelsLaneText.instructor.students;
const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';

const row = (alias: string, subjectId = S1, done = 1): StudentRow => ({
  alias,
  subjectId,
  subjectTitle: subjectId === S1 ? 'Anatomía' : 'Histología',
  accessUntil: '2027-06-01T00:00:00.000Z',
  lessonsDone: done,
  lessonsTotal: 4,
});

describe('labelStudents', () => {
  it('dos alumnos sin alias del mismo curso salen numerados y con llaves distintas', () => {
    const labeled = labelStudents(
      [row('Alumno'), row('Luna'), row('Alumno'), row('Alumno')],
      copy.sameAlias,
    );
    expect(labeled.map((r) => r.label)).toEqual(['Alumno (1)', 'Luna', 'Alumno (2)', 'Alumno (3)']);
    expect(new Set(labeled.map((r) => r.key)).size).toBe(4);
  });

  it('el mismo alias en dos cursos no se numera, porque el curso ya los distingue', () => {
    const labeled = labelStudents([row('Luna', S1), row('Luna', S2)], copy.sameAlias);
    expect(labeled.map((r) => r.label)).toEqual(['Luna', 'Luna']);
    expect(new Set(labeled.map((r) => r.key)).size).toBe(2);
  });

  it('conserva el orden y los datos de cada renglón', () => {
    const labeled = labelStudents([row('Sol', S2, 3)], copy.sameAlias);
    expect(labeled[0]).toMatchObject({ alias: 'Sol', subjectId: S2, lessonsDone: 3, label: 'Sol' });
  });
});

describe('searchStudents', () => {
  const all = labelStudents(
    [row('José Ángel'), row('Luna'), row('Alumno'), row('Alumno')],
    copy.sameAlias,
  );

  it('busca sin importar mayúsculas ni acentos', () => {
    expect(searchStudents(all, 'jose angel').map((r) => r.label)).toEqual(['José Ángel']);
    expect(searchStudents(all, '  LUN ').map((r) => r.label)).toEqual(['Luna']);
  });

  it('vacía regresa todos, y sin coincidencias ninguno', () => {
    expect(searchStudents(all, '   ')).toHaveLength(4);
    expect(searchStudents(all, 'zzz')).toHaveLength(0);
  });

  it('encuentra a un alumno numerado por su número', () => {
    expect(searchStudents(all, 'alumno (2)').map((r) => r.label)).toEqual(['Alumno (2)']);
  });
});

describe('studentsCsv', () => {
  const text = { columns: copy.exportColumns, formatDate: (iso: string) => iso.slice(0, 10) };

  it('lleva las columnas de la pantalla y un renglón por alumno, sin correo ni id', () => {
    const csv = studentsCsv(
      labelStudents([row('Luna', S1, 2), row('Sol', S2)], copy.sameAlias),
      text,
    );
    expect(csv).toBe(
      [
        '"Alias","Curso","Clases terminadas","Clases del curso","Acceso hasta"',
        '"Luna","Anatomía","2","4","2027-06-01"',
        '"Sol","Histología","1","4","2027-06-01"',
        '',
      ].join('\r\n'),
    );
    expect(csv).not.toContain('@');
    expect(csv).not.toContain(S1);
  });

  it('un alias que parece fórmula o trae comillas no se ejecuta ni rompe la celda', () => {
    const csv = studentsCsv(
      labelStudents([row('=HYPERLINK("x")'), row('Ana "la" Doc, MD')], copy.sameAlias),
      text,
    );
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"Ana ""la"" Doc, MD"');
  });

  it('con alias repetidos exporta el nombre numerado que se ve en la lista', () => {
    const csv = studentsCsv(labelStudents([row('Alumno'), row('Alumno')], copy.sameAlias), text);
    expect(csv).toContain('"Alumno (1)"');
    expect(csv).toContain('"Alumno (2)"');
  });
});
