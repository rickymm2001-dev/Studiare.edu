import { describe, expect, it } from 'vitest';
import { peopleLaneText } from '@/i18n/lanes/people';
import { checkRates } from './promoterRates';

const text = peopleLaneText.promoter;

describe('checkRates', () => {
  it('al dar de alta pide las dos tasas o ninguna', () => {
    expect(checkRates('', '').directError).toBeNull();
    expect(checkRates('5', '').secondError).toBe(text.bothOrNone);
    expect(checkRates('', '5').directError).toBe(text.bothOrNone);
    expect(checkRates('20', '10')).toMatchObject({
      direct: 20,
      second: 10,
      directError: null,
      secondError: null,
    });
  });

  it('valida rangos y que el segundo no supere al directo', () => {
    expect(checkRates('31', '10').directError).toBe(text.directRange);
    expect(checkRates('20', '21').secondError).toBe(text.secondRange);
    expect(checkRates('5', '8').secondError).toBe(text.secondAboveDirect);
  });

  it('al editar completa lo que falta con la tasa vigente', () => {
    const mode = { kind: 'edit', directPct: 20, secondPct: 10 } as const;
    expect(checkRates('5', '', mode).directError).toBe(text.directBelowSecond(10));
    expect(checkRates('15', '', mode)).toMatchObject({ directError: null, secondError: null });
    expect(checkRates('', '25', mode).secondError).toBe(text.secondRange);
    expect(checkRates('', '18', mode).secondError).toBeNull();
    expect(checkRates('12', '15', mode).secondError).toBe(text.secondAboveDirect);
  });
});
