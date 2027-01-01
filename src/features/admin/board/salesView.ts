// Cómo se cuentan y se escriben las ventas del tablero. Lo que se ve en la gráfica, el eje corto, el nombre de cada punto
// y cuánto cambió contra el periodo anterior. Funciones puras. Las fechas van en la hora de la app, igual que las agrupa la base
import type { SalesBucket, SalesPoint, SalesSeries } from '@/data/admin/sales/types';

const ZONE = 'America/Merida';
const part = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-MX', { timeZone: ZONE, ...options });

const formats = {
  hour: part({ hour: '2-digit', minute: '2-digit', hour12: false }),
  day: part({ day: 'numeric', month: 'short' }),
  month: part({ month: 'short' }),
  year: part({ year: 'numeric' }),
  year2: part({ year: '2-digit' }),
  hourFull: part({ weekday: 'long', hour: '2-digit', minute: '2-digit', hour12: false }),
  dayFull: part({ day: 'numeric', month: 'long', year: 'numeric' }),
  monthFull: part({ month: 'long', year: 'numeric' }),
};

const bare = (text: string) => text.replace(/\./g, '').replace(/\p{Zs}/gu, ' ');

/** Bajo el eje, como abr-26 */
export function bucketLabel(bucket: SalesBucket, iso: string): string {
  const at = new Date(iso);
  switch (bucket) {
    case 'hour':
      return formats.hour.format(at);
    case 'day':
    case 'week':
      return bare(formats.day.format(at)).replace(' ', '-');
    case 'month':
      return `${bare(formats.month.format(at)).slice(0, 3)}-${formats.year2.format(at)}`;
    case 'year':
      return formats.year.format(at);
  }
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

const whole = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
const pctFormat = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });

/** Con su signo, como +6,500 */
export const signedMoney = (value: number): string => {
  const rounded = Math.round(value);
  return `${rounded < 0 ? '−' : '+'}${whole.format(Math.abs(rounded))}`;
};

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

/** Los puntos de la gráfica. Sin una sola compra no hay línea que ver, así que va vacía */
export function salesDots(series: SalesSeries, view: SalesView): SalesDot[] {
  if (series.points.every((point) => point.incomeMxn === 0 && point.students === 0)) return [];
  // En centavos, para que la suma termine justo en el total
  let cents = 0;
  return series.points.map((point) => {
    cents += Math.round(point.incomeMxn * 100);
    return {
      label: bucketLabel(series.bucket, point.start),
      fullLabel: bucketName(series.bucket, point.start),
      value: view === 'students' ? point.students : view === 'each' ? point.incomeMxn : cents / 100,
    };
  });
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
