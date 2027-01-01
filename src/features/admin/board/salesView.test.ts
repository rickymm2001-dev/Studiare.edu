import { describe, expect, it } from 'vitest';
import { SALES_RANGES, type SalesPoint, type SalesSeries } from '@/data/admin/sales/types';
import {
  bucketLabel,
  bucketName,
  moneyTick,
  needsDays,
  salesChange,
  salesDots,
  signedMoney,
  yearByDay,
} from './salesView';

const point = (start: string, incomeMxn: number, students = 1): SalesPoint => ({
  start,
  incomeMxn,
  students,
});
const serie = (bucket: SalesSeries['bucket'], points: SalesPoint[]): SalesSeries => ({
  bucket,
  points,
  totalMxn: points.reduce((sum, item) => sum + item.incomeMxn, 0),
  previousMxn: null,
});
/** Días de prueba desde una fecha, a la medianoche de Mérida */
const days = (from: string, n: number, incomeMxn = 1) =>
  Array.from({ length: n }, (_, i) =>
    point(new Date(Date.parse(from) + i * 86_400_000).toISOString(), incomeMxn),
  );

describe('salesView', () => {
  it('escribe cada periodo corto bajo el eje y completo en el detalle', () => {
    const at = '2026-04-01T06:00:00Z';
    expect(bucketLabel('month', at)).toBe('abr 26');
    expect(bucketName('month', at)).toBe('abril de 2026');
    expect(bucketLabel('year', at)).toBe('2026');
    expect(bucketLabel('day', at)).toBe('1 abr');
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
      amount: '+$168.00',
    });
    expect(salesChange({ totalMxn: 500, previousMxn: 1000 })).toEqual({
      kind: 'down',
      pct: '50%',
      amount: '−$500.00',
    });
    expect(salesChange({ totalMxn: 1000, previousMxn: 1000 })).toEqual({ kind: 'same' });
  });

  it('sin ventas antes no inventa un porcentaje', () => {
    expect(salesChange({ totalMxn: 900, previousMxn: 0 })).toEqual({
      kind: 'fromZero',
      amount: '+$900.00',
    });
    expect(salesChange({ totalMxn: 0, previousMxn: 0 })).toEqual({ kind: 'total' });
    expect(salesChange({ totalMxn: 900, previousMxn: null })).toEqual({ kind: 'total' });
  });

  it('una diferencia lleva su signo', () => {
    expect(signedMoney(6500)).toBe('+$6,500.00');
  });
});

describe('lo que se ve en la gráfica', () => {
  // Cada periodo con el paso que usa la base para él
  const STEPS = {
    '1D': 'hour',
    '5D': 'day',
    '1M': 'day',
    '6M': 'month',
    YTD: 'month',
    '1A': 'month',
    '5A': 'month',
    MAX: 'year',
  } as const;

  it.each(SALES_RANGES)('en %s lo acumulado termina en el total del periodo', (range) => {
    const series = serie(STEPS[range], [
      point('2026-01-01T06:00:00Z', 10.1),
      point('2026-02-01T06:00:00Z', 0, 0),
      point('2026-03-01T06:00:00Z', 20.2, 2),
    ]);
    const running = salesDots(series, 'running');
    expect(running.map((dot) => dot.value)).toEqual([10.1, 10.1, 30.3]);
    expect(salesDots(series, 'each').map((dot) => dot.value)).toEqual([10.1, 0, 20.2]);
    expect(salesDots(series, 'students').map((dot) => dot.value)).toEqual([1, 0, 2]);
    expect(running[0]).toMatchObject({
      label: bucketLabel(STEPS[range], '2026-01-01T06:00:00Z'),
      fullLabel: bucketName(STEPS[range], '2026-01-01T06:00:00Z'),
    });
  });

  it('una devolución baja lo acumulado', () => {
    const series = serie('day', [
      point('2026-01-01T06:00:00Z', 50),
      point('2026-01-02T06:00:00Z', -20, 0),
    ]);
    expect(salesDots(series, 'running').map((dot) => dot.value)).toEqual([50, 30]);
  });

  it('sin una sola compra no hay línea', () => {
    const series = serie('day', [point('2026-01-01T06:00:00Z', 0, 0)]);
    expect(salesDots(series, 'running')).toEqual([]);
  });

  it('al empezar el año cuenta los días con los de 1M, desde el 1 de enero', () => {
    const year = serie('month', [point('2027-01-01T06:00:00Z', 10)]);
    const month = serie('day', days('2026-12-12T06:00:00Z', 30));
    expect(needsDays(year)).toBe(true);
    const daily = yearByDay(year, month);
    expect(daily?.bucket).toBe('day');
    expect(daily?.points).toHaveLength(10);
    expect(daily?.points[0]?.start).toBe('2027-01-01T06:00:00.000Z');
    // El total y el periodo anterior siguen siendo los del año
    expect(daily?.totalMxn).toBe(year.totalMxn);
  });

  it('si el último mes no cubre desde enero, el año se queda por mes', () => {
    const year = serie('month', [
      point('2027-01-01T06:00:00Z', 10),
      point('2027-02-01T06:00:00Z', 10),
    ]);
    expect(yearByDay(year, serie('day', days('2027-01-20T06:00:00Z', 31)))).toBeNull();
    expect(needsDays(serie('month', [...year.points, ...year.points]))).toBe(false);
  });
});
