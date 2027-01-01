// El plazo para seguir una subida cortada lo pone el servidor, 6 horas desde que empezó. Puede caer al día siguiente
import { describe, expect, it } from 'vitest';
import { resumeUntil } from './lessonVideo';

const at = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute);
const said = (end: Date, now: Date) =>
  resumeUntil(end.toISOString(), now).replace(/[\u00a0\u202f]/g, ' ');

describe('hasta cuándo se puede seguir una subida', () => {
  it('dice la hora de hoy', () => {
    expect(said(at(4, 18, 40), at(4, 13))).toBe(
      'Tienes hasta hoy a las 6:40 p.m. para terminarla.',
    );
  });

  it('una que empezó en la noche vence mañana', () => {
    expect(said(at(5, 3, 5), at(4, 22))).toBe(
      'Tienes hasta mañana a las 3:05 a.m. para terminarla.',
    );
  });

  it('a la una va en singular', () => {
    expect(said(at(4, 13, 10), at(4, 9))).toContain('hoy a la 1:10 p.m.');
  });

  it('con el reloj de la computadora mal puesto da la fecha', () => {
    expect(said(at(9, 10), at(4, 9))).toContain('9 de enero de 2027 a las 10:00 a.m.');
  });
});
