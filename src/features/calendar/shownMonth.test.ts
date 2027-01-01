import { describe, expect, it } from 'vitest';
import { addDays } from '@/engines/studyDay';
import { monthOfDays } from './shownMonth';

const week = (from: string, days = 7) => Array.from({ length: days }, (_, n) => addDays(from, n));

describe('de qué mes habla la semana', () => {
  it('del mes del día elegido, aunque casi toda la semana sea del otro', () => {
    expect(monthOfDays(week('2026-12-28'), '2027-01-01')).toEqual({ year: 2027, month: 1 });
    expect(monthOfDays(week('2026-12-28'), '2026-12-30')).toEqual({ year: 2026, month: 12 });
  });

  it('si el elegido no está a la vista, del mes con más días', () => {
    expect(monthOfDays(week('2026-12-28'), '2027-01-20')).toEqual({ year: 2026, month: 12 });
    expect(monthOfDays(week('2027-01-25'), '2027-01-01')).toEqual({ year: 2027, month: 1 });
    // En el teléfono son tres días
    expect(monthOfDays(week('2027-01-30', 3), '2027-01-01')).toEqual({ year: 2027, month: 1 });
    expect(monthOfDays(week('2027-01-31', 3), '2027-01-01')).toEqual({ year: 2027, month: 2 });
  });
});
