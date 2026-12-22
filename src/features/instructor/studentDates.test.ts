// Agrupar las fechas de los alumnos por día, tipo y curso
import { describe, expect, it } from 'vitest';
import type { StudentDateRow } from '@/data/instructor/instructorApi';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { groupStudentDates, platformToday } from './studentDates';

const TODAY = '2027-01-15';
const { sameName } = studentDatesText.instructor;
const row = (patch: Partial<StudentDateRow> = {}): StudentDateRow => ({
  name: 'Ana',
  subjectId: 's1',
  subjectTitle: 'Bioquímica',
  kind: 'partial',
  day: '2027-02-03',
  note: '',
  ...patch,
});
const group = (rows: StudentDateRow[]) => groupStudentDates(rows, TODAY, sameName);

describe('groupStudentDates', () => {
  it('junta el mismo examen del mismo día y deja aparte otro curso, tipo o día', () => {
    const { upcoming } = group([
      row(),
      row({ name: 'Beto', note: 'Temas 1 a 4' }),
      row({ kind: 'ordinary' }),
      row({ subjectId: 's2', subjectTitle: 'Fisiología' }),
      row({ day: '2027-02-01' }),
    ]);
    expect(upcoming.map((item) => [item.day, item.subjectTitle, item.kind])).toEqual([
      ['2027-02-01', 'Bioquímica', 'partial'],
      ['2027-02-03', 'Bioquímica', 'partial'],
      ['2027-02-03', 'Bioquímica', 'ordinary'],
      ['2027-02-03', 'Fisiología', 'partial'],
    ]);
    expect(upcoming[1]?.entries).toEqual([
      { label: 'Ana', note: '' },
      { label: 'Beto', note: 'Temas 1 a 4' },
    ]);
  });

  it('hoy cuenta como próximo, y lo pasado va de lo más reciente a lo más viejo', () => {
    const { upcoming, past } = group([
      row({ day: '2027-01-02' }),
      row({ day: TODAY }),
      row({ day: '2027-01-14' }),
    ]);
    expect(upcoming.map((item) => item.day)).toEqual([TODAY]);
    expect(past.map((item) => item.day)).toEqual(['2027-01-14', '2027-01-02']);
  });

  it('dos alumnos con el mismo nombre llevan número', () => {
    const { upcoming } = group([row(), row(), row({ name: 'Beto' })]);
    expect(upcoming[0]?.entries.map((entry) => entry.label)).toEqual([
      'Ana (1)',
      'Ana (2)',
      'Beto',
    ]);
  });
});

describe('platformToday', () => {
  it('es el día de la Ciudad de México, no el de UTC', () => {
    expect(platformToday(new Date('2027-01-16T03:00:00Z'))).toBe('2027-01-15');
    expect(platformToday(new Date('2027-01-16T07:00:00Z'))).toBe('2027-01-16');
  });
});

describe('los textos', () => {
  it('dicen el día, el examen y el curso en una frase', () => {
    const { dayAndTitle, dayLabel, dateTitle, instructor } = studentDatesText;
    expect(dayAndTitle(dayLabel('2027-02-03', TODAY), dateTitle('partial', 'Bioquímica'))).toBe(
      '3 de febrero, parcial de Bioquímica',
    );
    expect(dayLabel('2028-02-03', TODAY)).toBe('3 de febrero de 2028');
    expect(instructor.students(1)).toBe('1 alumno');
    expect(instructor.students(12)).toBe('12 alumnos');
  });
});
