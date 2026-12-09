import { describe, expect, it } from 'vitest';
import { formatMxn, parseMoneyInput } from './money';

describe('parseMoneyInput', () => {
  it('lee punto y coma con hasta dos decimales', () => {
    expect(parseMoneyInput('12.34')).toBe(12.34);
    expect(parseMoneyInput(' 7,5 ')).toBe(7.5);
    expect(parseMoneyInput('$ 3')).toBe(3);
  });

  it('rechaza cero, negativos, de más de dos decimales y texto', () => {
    for (const bad of ['', '0', '0.00', '-1', '1.234', 'abc', '1,2,3', '1 000', '123456789']) {
      expect(parseMoneyInput(bad), bad).toBeNull();
    }
  });
});

describe('formatMxn', () => {
  it('da pesos con centavos y sin espacios que no se rompen', () => {
    const text = formatMxn(1.5);
    expect(text).toContain('1.50');
    expect(text).not.toMatch(/\u00a0/);
  });
});
