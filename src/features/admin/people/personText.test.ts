import { describe, expect, it } from 'vitest';
import { ageOn, personName, plainDay, shortDay } from './personText';

describe('personName', () => {
  it('prefiere el nombre completo, luego el alias', () => {
    expect(personName({ fullName: 'Alumna Prueba', alias: 'alu' })).toBe('Alumna Prueba');
    expect(personName({ fullName: '  ', alias: 'alu' })).toBe('alu');
    expect(personName({ fullName: null, alias: null })).toBe('Sin nombre');
  });
});

describe('fechas', () => {
  it('escribe el día de Mérida y el de nacimiento sin moverlo', () => {
    // Las 3 de la mañana del 11 en UTC son todavía el 10 en Mérida
    expect(shortDay('2026-12-11T03:00:00Z')).toBe('10/12/2026');
    expect(plainDay('2001-02-13')).toBe('13 de febrero de 2001');
  });

  it('cuenta los años cumplidos, no los que cumple este año', () => {
    expect(ageOn('2001-02-13', '2026-12-15')).toBe(25);
    expect(ageOn('2001-12-16', '2026-12-15')).toBe(24);
    expect(ageOn('2001-12-15', '2026-12-15')).toBe(25);
  });
});
