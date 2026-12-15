import { describe, expect, it } from 'vitest';
import {
  balanceText,
  bucketLabel,
  bucketName,
  moneyTick,
  salesChange,
  signedMoney,
} from './salesView';

describe('salesView', () => {
  it('escribe cada periodo corto bajo el eje y completo en el detalle', () => {
    const at = '2026-04-01T06:00:00Z';
    expect(bucketLabel('month', at)).toBe('abr-26');
    expect(bucketName('month', at)).toBe('abril de 2026');
    expect(bucketLabel('year', at)).toBe('2026');
    expect(bucketLabel('day', at)).toBe('1-abr');
    expect(bucketLabel('hour', '2026-04-01T20:00:00Z')).toBe('14:00');
    expect(bucketName('week', at)).toBe('Semana del 1 de abril de 2026');
  });

  it('las marcas del dinero van cortas', () => {
    expect([0, 500, 1000, 2500, 140_000, 1_500_000].map(moneyTick)).toEqual([
      '$0',
      '$500',
      '$1K',
      '$2.5K',
      '$140K',
      '$1.5M',
    ]);
  });

  it('dice cuánto subió o bajó contra el periodo anterior', () => {
    expect(salesChange({ totalMxn: 1168, previousMxn: 1000 })).toEqual({
      kind: 'up',
      pct: '16.8%',
      amount: '+168',
    });
    expect(salesChange({ totalMxn: 500, previousMxn: 1000 })).toEqual({
      kind: 'down',
      pct: '50%',
      amount: '−500',
    });
    expect(salesChange({ totalMxn: 1000, previousMxn: 1000 })).toEqual({ kind: 'same' });
  });

  it('sin ventas antes no inventa un porcentaje', () => {
    expect(salesChange({ totalMxn: 900, previousMxn: 0 })).toEqual({
      kind: 'fromZero',
      amount: '+900',
    });
    expect(salesChange({ totalMxn: 0, previousMxn: 0 })).toEqual({ kind: 'total' });
    expect(salesChange({ totalMxn: 900, previousMxn: null })).toEqual({ kind: 'total' });
  });

  it('el balance lleva su signo', () => {
    expect(balanceText(15_000)).toBe('+ 15,000 MXN');
    expect(balanceText(-40.2)).toBe('− 40 MXN');
    expect(balanceText(0)).toBe('0 MXN');
    expect(signedMoney(6500)).toBe('+6,500');
  });
});
