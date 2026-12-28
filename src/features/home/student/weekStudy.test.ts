// Lo que se suma a «Estudio esta semana» además de los minutos de la bitácora (hallazgo B24)
import { describe, expect, it } from 'vitest';
import type { MySubject } from '@/data/catalog/myCourses';
import { myCourses } from '@/features/store/testFixtures';
import { lessonsWatchedSince, quizzesSentSince, weekMonday, weekStartsAt } from './weekStudy';

const TZ = 'America/Mexico_City';

describe('la semana de estudio', () => {
  it('empieza el lunes, también si hoy es lunes o domingo', () => {
    expect(weekMonday('2027-01-15')).toBe('2027-01-11');
    expect(weekMonday('2027-01-11')).toBe('2027-01-11');
    expect(weekMonday('2027-01-17')).toBe('2027-01-11');
    // Cruza de mes y de año
    expect(weekMonday('2027-01-01')).toBe('2026-12-28');
  });

  it('empieza el lunes a las 4 a. m. del alumno', () => {
    expect(new Date(weekStartsAt('2027-01-15', TZ)).toISOString()).toBe('2027-01-11T10:00:00.000Z');
    expect(new Date(weekStartsAt('2027-01-15', 'UTC')).toISOString()).toBe(
      '2027-01-11T04:00:00.000Z',
    );
  });
});

describe('clases con reproducción esta semana', () => {
  const since = Date.parse('2027-01-11T10:00:00Z');
  const subjects = (): MySubject[] => myCourses().subjects;

  it('cuenta cada clase una vez si su último aviso cae en la semana y ya juntó un minuto', () => {
    const data = subjects();
    const [first, second] = data[0]?.blocks[0]?.lessons ?? [];
    if (!first || !second) throw new Error('fixture');
    first.lastWatchedAt = '2027-01-12T18:00:00Z';
    second.watchedSeconds = 600;
    second.lastWatchedAt = '2027-01-14T18:00:00Z';
    expect(lessonsWatchedSince(data, since)).toBe(2);
    // La misma clase en otra materia no cuenta dos veces
    const copy = data[0];
    if (!copy) throw new Error('fixture');
    data.push({ ...copy, id: 'copia' });
    expect(lessonsWatchedSince(data, since)).toBe(2);
  });

  it('no cuenta lo de antes del lunes, lo que no llegó a un minuto ni la clase sin aviso', () => {
    const data = subjects();
    const [first, second] = data[0]?.blocks[0]?.lessons ?? [];
    if (!first || !second) throw new Error('fixture');
    // Un minuto antes de que empiece la semana
    first.lastWatchedAt = '2027-01-11T09:59:00Z';
    // Esta semana, pero solo 59 segundos vistos en total
    second.watchedSeconds = 59;
    second.lastWatchedAt = '2027-01-13T18:00:00Z';
    expect(lessonsWatchedSince(data, since)).toBe(0);
    // Sin aviso, aunque esté marcada a mano, no se sabe cuándo fue
    second.lastWatchedAt = null;
    second.seenMarked = true;
    second.watchedSeconds = 600;
    expect(lessonsWatchedSince(data, since)).toBe(0);
    // Una fecha que no se entiende se ignora
    first.lastWatchedAt = 'no es fecha';
    expect(lessonsWatchedSince(data, since)).toBe(0);
    expect(lessonsWatchedSince([], since)).toBe(0);
  });

  it('justo al empezar la semana ya cuenta', () => {
    const data = subjects();
    const first = data[0]?.blocks[0]?.lessons[0];
    if (!first) throw new Error('fixture');
    first.lastWatchedAt = '2027-01-11T10:00:00Z';
    expect(lessonsWatchedSince(data, since)).toBe(1);
  });
});

describe('cuestionarios enviados esta semana', () => {
  const since = Date.parse('2027-01-11T10:00:00Z');

  it('cuenta los que se enviaron desde el lunes y deja fuera los de antes', () => {
    expect(
      quizzesSentSince(
        [Date.parse('2027-01-10T10:00:00Z'), since, Date.parse('2027-01-14T18:00:00Z'), Number.NaN],
        since,
      ),
    ).toBe(2);
    expect(quizzesSentSince([], since)).toBe(0);
  });
});
