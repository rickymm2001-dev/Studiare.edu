// Cómo se cuentan y se escriben las ventas del tablero. Lo que se ve en la gráfica, el eje corto, el nombre de cada punto
// y cuánto cambió contra el periodo anterior. Funciones puras. Las fechas van en la hora de la app, igual que las agrupa la base
import { formatMxn } from '@/data/admin/courses/money';
import type { SalesBucket, SalesPoint, SalesSeries } from '@/data/admin/sales/types';
import { panelDataText } from '@/i18n/lanes/panelData';

const ZONE = 'America/Merida';
const part = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-MX', { timeZone: ZONE, ...options });

const formats = {
  hour: part({ hour: '2-digit', minute: '2-digit', hour12: false }),
  dayHour: part({ weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }),
  day: part({ day: 'numeric', month: 'short' }),
  month: part({ month: 'short' }),
  year: part({ year: 'numeric' }),
  year2: part({ year: '2-digit' }),
  hourFull: part({ weekday: 'long', hour: '2-digit', minute: '2-digit', hour12: false }),
  dayFull: part({ day: 'numeric', month: 'long', year: 'numeric' }),
  monthFull: part({ month: 'long', year: 'numeric' }),
};

const bare = (text: string) => text.replace(/\./g, '').replace(/\p{Zs}/gu, ' ');

/** Bajo el eje, como 16 dic, o dic 26 si cada punto es un mes */
export function bucketLabel(bucket: SalesBucket, iso: string): string {
  const at = new Date(iso);
  switch (bucket) {
    case 'hour':
      return formats.hour.format(at);
    case 'day':
    case 'week':
      return bare(formats.day.format(at));
    case 'month':
      return `${bare(formats.month.format(at)).slice(0, 3)} ${formats.year2.format(at)}`;
    case 'year':
      return formats.year.format(at);
  }
}

const DAY_MS = 86_400_000;

/**
 * Bajo el eje de una serie completa. Las horas de varios días llevan su día, como vie 14:00. Los días y las semanas que
 * cubren un año completo van como dic 26, porque una misma fecha de dos años se leería igual. 1A no llega a cubrirlo, pues la
 * base lo empieza el día 1 de hace once meses, y ahí cada fecha sale una sola vez
 */
function axisLabel({ bucket, points }: SalesSeries): (iso: string) => string {
  const span = Date.parse(points.at(-1)?.start ?? '') - Date.parse(points[0]?.start ?? '');
  if (bucket === 'hour' && span >= DAY_MS) {
    return (iso) => bare(formats.dayHour.format(new Date(iso))).replace(',', '');
  }
  const long = (bucket === 'day' || bucket === 'week') && span >= 365 * DAY_MS;
  return (iso) => bucketLabel(long ? 'month' : bucket, iso);
}

/** Con todas sus letras, para el detalle */
export function bucketName(bucket: SalesBucket, iso: string): string {
  const at = new Date(iso);
  switch (bucket) {
    case 'hour':
      return bare(formats.hourFull.format(at));
    case 'day':
      return bare(formats.dayFull.format(at));
    case 'week':
      return `Semana del ${bare(formats.dayFull.format(at))}`;
    case 'month':
      return bare(formats.monthFull.format(at));
    case 'year':
      return formats.year.format(at);
  }
}

/** Una marca del eje del dinero, como $20K */
export function moneyTick(value: number): string {
  const short = (n: number) => String(Math.round(n * 10) / 10);
  if (value >= 1_000_000) return `$${short(value / 1_000_000)}M`;
  if (value >= 1000) return `$${short(value / 1000)}K`;
  return `$${short(value)}`;
}

const pctFormat = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });

/** Con su signo y como se escribe todo el dinero, por ejemplo +$6,500.00 */
export const signedMoney = (value: number): string =>
  `${value < 0 ? '−' : '+'}${formatMxn(Math.abs(value))}`;

export const percentText = (value: number): string => `${pctFormat.format(value)}%`;

export type SalesChange =
  /** Sin periodo anterior, o los dos sin ventas. Se lee el total */
  | { kind: 'total' }
  | { kind: 'same' }
  | { kind: 'fromZero'; amount: string }
  | { kind: 'up' | 'down'; pct: string; amount: string };

export function salesChange(series: Pick<SalesSeries, 'totalMxn' | 'previousMxn'>): SalesChange {
  const { totalMxn, previousMxn } = series;
  if (previousMxn === null) return { kind: 'total' };
  const diff = totalMxn - previousMxn;
  if (previousMxn <= 0) {
    return totalMxn > 0 ? { kind: 'fromZero', amount: signedMoney(diff) } : { kind: 'total' };
  }
  if (Math.round(diff) === 0) return { kind: 'same' };
  return {
    kind: diff > 0 ? 'up' : 'down',
    pct: percentText(Math.abs((diff / previousMxn) * 100)),
    amount: signedMoney(diff),
  };
}

/** running suma desde el principio del periodo, each es lo de cada punto y students, cuántos compraron en él */
export type SalesView = 'running' | 'each' | 'students';

export interface SalesDot {
  label: string;
  fullLabel: string;
  value: number;
}

/**
 * Los puntos de la gráfica. Sin una sola compra no hay línea que ver, así que va vacía. Si la base manda el número de
 * ventas, el detalle de un punto de dinero también lo dice, acumulado o de ese punto según lo que se ve
 */
export function salesDots(series: SalesSeries, view: SalesView): SalesDot[] {
  if (series.points.every((point) => point.incomeMxn === 0 && point.students === 0)) return [];
  // En centavos, para que la suma termine justo en el total
  let cents = 0;
  let sales = 0;
  const label = axisLabel(series);
  return series.points.map((point) => {
    cents += Math.round(point.incomeMxn * 100);
    sales += point.sales ?? 0;
    const name = bucketName(series.bucket, point.start);
    return {
      label: label(point.start),
      fullLabel:
        view === 'students' || point.sales === undefined
          ? name
          : panelDataText.sales.point(name, view === 'each' ? point.sales : sales),
      value: view === 'students' ? point.students : view === 'each' ? point.incomeMxn : cents / 100,
    };
  });
}

/** Con más días que estos, un punto por día sale como un peine y no se lee */
const DAILY_MAX = 200;

export const tooManyDays = (series: SalesSeries): boolean =>
  series.bucket === 'day' && series.points.length > DAILY_MAX;

export interface WeeklySales {
  /** El dinero y las ventas de esos días, sumados de siete en siete desde el principio del periodo */
  money: SalesSeries;
  /**
   * Las semanas que ya cuenta la base, porque los alumnos distintos de una semana no salen de sumar sus días. null si no
   * las cubren
   */
  students: SalesSeries | null;
}

/** Un periodo largo por semana. Los totales siguen siendo los del periodo, solo cambia en cuántos puntos se ve */
export function byWeek(daily: SalesSeries, weeks: SalesSeries | null): WeeklySales {
  const points: SalesPoint[] = [];
  for (let from = 0; from < daily.points.length; from += 7) {
    const days = daily.points.slice(from, from + 7);
    const first = days[0];
    if (!first) continue;
    const sales = days.every((day) => day.sales !== undefined);
    points.push({
      start: first.start,
      // En centavos, para no arrastrar decimales
      incomeMxn: days.reduce((sum, day) => sum + Math.round(day.incomeMxn * 100), 0) / 100,
      // Solo dice que hubo compradores. La vista de Alumnos no lee este número
      students: Math.max(...days.map((day) => day.students)),
      ...(sales ? { sales: days.reduce((sum, day) => sum + (day.sales ?? 0), 0) } : {}),
    });
  }
  const start = Date.parse(daily.points[0]?.start ?? '');
  // Desde la semana en la que empieza el periodo
  const at =
    weeks?.bucket === 'week'
      ? weeks.points.findLastIndex((week) => Date.parse(week.start) <= start)
      : -1;
  return {
    money: { ...daily, bucket: 'week', points },
    students:
      weeks && at >= 0 ? { ...daily, bucket: 'week', points: weeks.points.slice(at) } : null,
  };
}

/** Con tan pocos meses, los del año todavía no dicen nada y los días del último mes alcanzan para contarlo */
export const needsDays = (year: SalesSeries): boolean =>
  year.bucket === 'month' && year.points.length <= 2;

/**
 * El año por día en lugar de por mes, mientras el último mes lo cubra completo. Los días salen de la misma lectura de la
 * base que usa 1M. null si no lo cubren
 */
export function yearByDay(year: SalesSeries, month: SalesSeries): SalesSeries | null {
  const from = Date.parse(year.points[0]?.start ?? '');
  const covered = Date.parse(month.points[0]?.start ?? '');
  if (month.bucket !== 'day' || !(covered <= from)) return null;
  const points: SalesPoint[] = month.points.filter((point) => Date.parse(point.start) >= from);
  return points.length > year.points.length ? { ...year, bucket: 'day', points } : null;
}
