import { describe, expect, it } from 'vitest';
import { nextUp, TOMORROW_MIN_SCHEDULED, type NextUpInput, type NextUpLesson } from './nextUp';

const lesson = (id: string, blockId: string, seen: boolean): NextUpLesson => ({
  id,
  title: `Clase ${id}`,
  blockId,
  seen,
});

const base: NextUpInput = {
  lessons: [lesson('a', 'b1', true), lesson('b', 'b1', false), lesson('c', 'b1', false)],
  currentLessonId: 'b',
  currentBlockTitle: 'Bloque uno',
  cards: { scheduled: 40, dueToday: 12, dueTomorrow: 20 },
  expiries: [],
  warningDays: 30,
};

describe('nextUp', () => {
  it('da los cuatro renglones en orden', () => {
    const rows = nextUp({ ...base, expiries: [{ title: 'Anatomía', days: 5 }] });
    expect(rows.map((row) => row.kind)).toEqual([
      'nextLesson',
      'tomorrowCards',
      'blockProgress',
      'expiring',
    ]);
    expect(rows[0]).toEqual({ kind: 'nextLesson', lessonId: 'c', title: 'Clase c' });
    expect(rows[1]).toEqual({ kind: 'tomorrowCards', state: 'ready', added: 8 });
    expect(rows[2]).toEqual({
      kind: 'blockProgress',
      blockTitle: 'Bloque uno',
      seen: 1,
      total: 3,
      remaining: 2,
    });
  });

  it('salta las clases ya vistas al buscar la siguiente', () => {
    const rows = nextUp({
      ...base,
      lessons: [lesson('a', 'b1', false), lesson('b', 'b1', true), lesson('c', 'b1', true)],
      currentLessonId: 'a',
    });
    expect(rows.find((row) => row.kind === 'nextLesson')).toBeUndefined();
  });

  it('sin clase actual no hay siguiente clase ni avance de bloque', () => {
    const rows = nextUp({ ...base, currentLessonId: null, currentBlockTitle: null });
    expect(rows.map((row) => row.kind)).toEqual(['tomorrowCards']);
    const unknown = nextUp({ ...base, currentLessonId: 'zzz' });
    expect(unknown.map((row) => row.kind)).toEqual(['tomorrowCards']);
  });

  it('con pocas tarjetas programadas dice calibrando y cuánto falta', () => {
    const rows = nextUp({ ...base, cards: { scheduled: 4, dueToday: 0, dueTomorrow: 3 } });
    expect(rows[1]).toEqual({
      kind: 'tomorrowCards',
      state: 'calibrating',
      have: 4,
      need: TOMORROW_MIN_SCHEDULED,
    });
  });

  it('sin pronóstico no hay renglón de tarjetas', () => {
    expect(nextUp({ ...base, cards: null }).some((row) => row.kind === 'tomorrowCards')).toBe(
      false,
    );
  });

  it('las tarjetas que se suman mañana nunca son negativas', () => {
    const rows = nextUp({ ...base, cards: { scheduled: 50, dueToday: 30, dueTomorrow: 30 } });
    expect(rows[1]).toEqual({ kind: 'tomorrowCards', state: 'ready', added: 0 });
  });

  it('el avance del bloque cuenta solo el bloque actual y cierra en cero faltantes', () => {
    const rows = nextUp({
      ...base,
      lessons: [lesson('a', 'b1', true), lesson('b', 'b1', true), lesson('x', 'b2', false)],
      currentLessonId: 'b',
    });
    const progress = rows.find((row) => row.kind === 'blockProgress');
    expect(progress).toMatchObject({ seen: 2, total: 2, remaining: 0 });
  });

  it('avisa los accesos por vencer, el más próximo primero, hasta dos y sin vencidos ni lejanos', () => {
    const rows = nextUp({
      ...base,
      expiries: [
        { title: 'Lejano', days: 31 },
        { title: 'Vencido', days: -1 },
        { title: 'B', days: 20 },
        { title: 'A', days: 3 },
        { title: 'C', days: 30 },
      ],
    });
    const expiring = rows.filter((row) => row.kind === 'expiring');
    expect(expiring).toEqual([
      { kind: 'expiring', title: 'A', days: 3 },
      { kind: 'expiring', title: 'B', days: 20 },
    ]);
  });
});
