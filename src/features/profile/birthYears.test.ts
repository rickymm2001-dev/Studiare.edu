import { describe, expect, it } from 'vitest';
import { AccountSchema } from '@/data/schemas/people';
import { BIRTH_YEAR_FIRST, BIRTH_YEAR_MAX, birthYearOptions } from './birthYears';

describe('años de nacimiento del formulario de la cuenta', () => {
  it('llega al último año que acepta el servidor, no a un tope viejo', () => {
    const years = birthYearOptions(new Date('2027-01-11T12:00:00Z'));
    expect(years[0]).toBe(BIRTH_YEAR_MAX);
    expect(years).toContain(2008);
    expect(years.at(-1)).toBe(BIRTH_YEAR_FIRST);
  });

  it('nunca ofrece un año que el servidor rechaza, aunque el calendario avance', () => {
    const years = birthYearOptions(new Date('2040-06-01T12:00:00Z'));
    expect(Math.max(...years)).toBe(BIRTH_YEAR_MAX);
  });

  it('tampoco ofrece un año que todavía no llega', () => {
    const years = birthYearOptions(new Date('2005-06-01T12:00:00Z'));
    expect(years[0]).toBe(2005);
  });

  it('el tope es el mismo del esquema de la cuenta', () => {
    const year = AccountSchema.shape.birthYear;
    expect(year.safeParse(BIRTH_YEAR_MAX).success).toBe(true);
    expect(year.safeParse(BIRTH_YEAR_MAX + 1).success).toBe(false);
    for (const option of birthYearOptions()) expect(year.safeParse(option).success).toBe(true);
  });
});
