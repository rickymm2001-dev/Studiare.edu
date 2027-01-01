import { describe, expect, it } from 'vitest';
import { SALES_RANGES, type SalesPoint, type SalesSeries } from '@/data/admin/sales/types';
import { panelDataText } from '@/i18n/lanes/panelData';
import {
  bucketLabel,
  bucketName,
  byWeek,
  moneyTick,
  needsDays,
  salesChange,
  salesDots,
  tooManyDays,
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
  // Cada periodo con el paso que usa la serie de siempre para él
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
    // Un día por hora cabe en un solo día. Los demás van con un punto por mes
    const at = (n: number) =>
      range === '1D' ? `2026-01-01T0${String(5 + n)}:00:00Z` : `2026-0${String(n)}-01T06:00:00Z`;
    const series = serie(STEPS[range], [
      point(at(1), 10.1),
      point(at(2), 0, 0),
      point(at(3), 20.2, 2),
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

  it('el detalle de un punto de dinero dice sus ventas si la base las manda, y el de alumnos no', () => {
    const series = serie('day', [
      { ...point('2026-12-16T06:00:00Z', 50), sales: 2 },
      { ...point('2026-12-17T06:00:00Z', 0, 0), sales: 0 },
      // Una venta que se devolvió cuenta como venta aunque su ingreso sea cero
      { ...point('2026-12-18T06:00:00Z', 0), sales: 1 },
    ]);
    const details = (view: Parameters<typeof salesDots>[1]) =>
      salesDots(series, view).map((dot) => dot.fullLabel);
    const names = series.points.map((item) => bucketName('day', item.start));
    const say = (counts: readonly number[]) =>
      counts.map((count, i) => panelDataText.sales.point(names[i] ?? '', count));
    expect(details('each')).toEqual(say([2, 0, 1]));
    expect(details('running')).toEqual(say([2, 2, 3]));
    expect(details('students')).toEqual(names);
    expect(details('each')).toEqual([
      '16 de diciembre de 2026, 2 ventas',
      '17 de diciembre de 2026, sin ventas',
      '18 de diciembre de 2026, 1 venta',
    ]);
    // Con la serie de siempre no hay ventas que decir, y no se ponen en cero
    expect(salesDots(serie('day', [point('2026-12-16T06:00:00Z', 50)]), 'each')).toMatchObject([
      { fullLabel: names[0] },
    ]);
  });

  it('las horas de varios días llevan su día bajo el eje, y las de un solo día no', () => {
    const hours = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        point(new Date(Date.parse('2027-01-01T06:00:00Z') + i * 3_600_000).toISOString(), 1),
      );
    const labels = (n: number) => salesDots(serie('hour', hours(n)), 'each').map((d) => d.label);
    expect(labels(24).slice(0, 2)).toEqual(['00:00', '01:00']);
    const five = labels(120);
    expect([five[0], five[38], five[119]]).toEqual(['vie 00:00', 'sáb 14:00', 'mar 23:00']);
    // Cada una es distinta, así se sabe de qué día es
    expect(new Set(five).size).toBe(120);
  });

  it('los días y las semanas que cubren un año dicen su mes y su año bajo el eje', () => {
    const labels = (bucket: 'day' | 'week', from: string, n: number, step: number) =>
      salesDots(
        serie(
          bucket,
          Array.from({ length: n }, (_, i) =>
            point(new Date(Date.parse(from) + i * step * 86_400_000).toISOString(), 1),
          ),
        ),
        'running',
      ).map((dot) => dot.label);
    const whole = labels('day', '2026-01-04T06:00:00Z', 366, 1);
    expect([whole[0], whole.at(-1)]).toEqual(['ene 26', 'ene 27']);
    // 1A el 4 de enero, como lo arma la base. Ninguna fecha se repite y el día dice más
    const year = labels('day', '2026-02-01T06:00:00Z', 338, 1);
    expect([year[0], year.at(-1)]).toEqual(['1 feb', '4 ene']);
    expect(new Set(year).size).toBe(338);
    // El año en curso completo tampoco repite
    const ytd = labels('day', '2026-01-01T06:00:00Z', 365, 1);
    expect([ytd[0], ytd.at(-1)]).toEqual(['1 ene', '31 dic']);
    const five = labels('week', '2022-01-03T06:00:00Z', 262, 7);
    expect([five[0], five.at(-1)]).toEqual(['ene 22', 'ene 27']);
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

describe('un año por semana', () => {
  // 338 días, como 1A el 4 de enero, con centavos para que se note si la suma se pierde
  const daily = serie(
    'day',
    days('2026-02-01T06:00:00Z', 338, 10.1).map((day) => ({ ...day, sales: 2 })),
  );
  const weeks = serie('week', [
    point('2026-01-22T06:00:00Z', 1, 7),
    point('2026-01-29T06:00:00Z', 1, 3),
    point('2026-02-05T06:00:00Z', 1, 4),
  ]);

  it('solo se agrupa cuando un punto por día ya no se lee', () => {
    expect(tooManyDays(daily)).toBe(true);
    expect(tooManyDays(serie('day', days('2026-07-01T06:00:00Z', 184)))).toBe(false);
    expect(tooManyDays(serie('week', daily.points))).toBe(false);
  });

  it('el dinero y las ventas suman lo mismo que por día', () => {
    const { money } = byWeek(daily, null);
    expect(money.bucket).toBe('week');
    expect(money.points).toHaveLength(49);
    expect(money.points[0]).toMatchObject({ start: daily.points[0]?.start, sales: 14 });
    expect(salesDots(money, 'running').at(-1)?.value).toBe(
      salesDots(daily, 'running').at(-1)?.value,
    );
    expect(money.points.reduce((sum, week) => sum + (week.sales ?? 0), 0)).toBe(676);
    expect(money.totalMxn).toBe(daily.totalMxn);
  });

  it('los alumnos de cada semana son los que cuenta la base y no la suma de sus días', () => {
    const { students } = byWeek(daily, weeks);
    // Desde la semana en la que empieza el periodo
    expect(students?.points.map((week) => week.students)).toEqual([3, 4]);
    expect(students?.bucket).toBe('week');
  });

  it('sin las semanas de la base no inventa alumnos', () => {
    expect(byWeek(daily, null).students).toBeNull();
    expect(byWeek(daily, serie('month', weeks.points)).students).toBeNull();
  });
});
