import { describe, expect, it } from 'vitest';
import { endOfDayIso, isAllowedEnd, showDate, todayInMerida, usualEnd } from './courseAdminDates';

describe('endOfDayIso', () => {
  it('da el final del día en Mérida', () => {
    expect(endOfDayIso('2027-03-10')).toBe('2027-03-11T05:59:59.000Z');
  });

  it('rechaza lo que no es fecha', () => {
    expect(endOfDayIso('')).toBeNull();
    expect(endOfDayIso('10/03/2027')).toBeNull();
    expect(endOfDayIso('2027-13-40')).toBeNull();
  });
});

describe('isAllowedEnd', () => {
  const now = new Date('2027-01-01T12:00:00.000Z');
  it('acepta el futuro hasta cinco años', () => {
    expect(isAllowedEnd('2027-02-01T00:00:00.000Z', now)).toBe(true);
    expect(isAllowedEnd('2031-12-01T00:00:00.000Z', now)).toBe(true);
  });
  it('rechaza el pasado y más de cinco años', () => {
    expect(isAllowedEnd('2026-12-31T00:00:00.000Z', now)).toBe(false);
    expect(isAllowedEnd('2032-06-01T00:00:00.000Z', now)).toBe(false);
  });
});

describe('usualEnd', () => {
  it('son seis meses desde hoy en Mérida, también al cambiar de año', () => {
    expect(usualEnd(new Date('2027-03-10T12:00:00.000Z'))).toBe('2027-09-10');
    expect(usualEnd(new Date('2027-10-15T12:00:00.000Z'))).toBe('2028-04-15');
  });
  it('si ese mes es más corto, da su último día', () => {
    expect(usualEnd(new Date('2027-08-31T12:00:00.000Z'))).toBe('2028-02-29');
    expect(usualEnd(new Date('2026-08-30T12:00:00.000Z'))).toBe('2027-02-28');
  });
});

describe('showDate', () => {
  it('lleva el año y la hora de Mérida', () => {
    const shown = showDate('2027-03-10T12:00:00.000Z');
    expect(shown).toContain('2027');
    expect(shown).toContain('06:00');
  });
});

describe('todayInMerida', () => {
  it('de noche en Mérida sigue siendo el mismo día aunque en UTC ya sea el siguiente', () => {
    expect(todayInMerida(new Date('2027-03-11T03:30:00.000Z'))).toBe('2027-03-10');
    expect(todayInMerida(new Date('2027-03-11T07:00:00.000Z'))).toBe('2027-03-11');
  });
});
