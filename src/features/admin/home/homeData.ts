// Lo que lee Inicio de Administración y sus cuentas. Todo sale de funciones que el panel ya usa en otros apartados, la
// gráfica de ventas, el buscador de compras, Personas, la mudanza de videos, los errores del navegador y las solicitudes
// para eliminar cursos. Aquí solo se suman y se agrupan. Nada se inventa, y una lectura que falla se dice
import type { FoundOrder, OrderSearchFilters } from '@/data/admin/orders/types';
import { NO_ORDER_FILTERS } from '@/data/admin/orders/types';
import { orderSearchApi } from '@/data/admin/orders/api';
import { directoryApi } from '@/data/admin/people/api';
import type { DirectoryPage } from '@/data/admin/people/directoryTypes';
import {
  readNewStudents,
  type NewStudentsCount,
  type NewStudentsRead,
} from '@/data/admin/people/newStudentsApi';
import type { PeopleResult } from '@/data/admin/people/peopleApi';
import { salesInsightsApi } from '@/data/admin/sales/api';
import type { SalesInsightsApi, SalesSeries } from '@/data/admin/sales/types';
import { videoMovesApi, type VideoMove } from '@/data/admin/videoMoves';
import {
  CLIENT_ERROR_ROWS,
  fetchClientErrors,
  type ClientErrorRow,
} from '@/data/cloud/clientErrors';
import { loadCloud } from '@/data/cloud/client';
import { courseDeletionApi } from '@/data/courses/deletion/api';
import type { CourseDeletionApi } from '@/data/courses/deletion/types';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { HomeResult } from '@/features/shared/panels/HomeCard';
import { todayInMerida } from '../courseAdminDates';

const DAY_MS = 86_400_000;
/** El tope del buscador de compras en una sola lectura */
export const ORDERS_MAX = 1000;
/** El tope de una página de Personas */
const PEOPLE_MAX = 100;
/** Con menos compras que estas, un orden de lo más vendido no dice nada todavía */
export const TOP_MIN_ORDERS = 5;
const TOP_ROWS = 5;

export interface Glance {
  todayMxn: number;
  weekMxn: number;
  monthMxn: number;
}

/** La serie viene por día y termina hoy, así que los periodos cortos salen de sumar sus últimos puntos */
export function glanceOf(series: SalesSeries): Glance {
  const last = (days: number) =>
    series.points.slice(-days).reduce((sum, point) => sum + point.incomeMxn, 0);
  return { todayMxn: last(1), weekMxn: last(7), monthMxn: series.totalMxn };
}

export interface PendingOrders {
  total: number;
  /** null si no llegaron todas y la suma quedaría corta */
  amountMxn: number | null;
  latest: readonly FoundOrder[];
}

export function pendingOf(rows: readonly FoundOrder[], total: number): PendingOrders {
  return {
    total,
    amountMxn: rows.length < total ? null : rows.reduce((sum, row) => sum + row.chargedMxn, 0),
    latest: rows.slice(0, 3),
  };
}

export interface NewStudents {
  week: number;
  month: number;
  /** La página se llenó y puede haber más */
  weekMore: boolean;
  monthMore: boolean;
  latest: readonly { id: string; name: string | null; createdAt: string }[];
  /**
   * Las cuentas cargadas del sitio anterior en esas ventanas, que no cuentan como nuevas. Sin dato cuando el servidor
   * todavía no las separa y el conteo sale de Personas, que sí las incluye
   */
  migrated?: { week: number; month: number };
}

/** Personas llega de la cuenta más nueva a la más vieja */
export function newStudentsOf(page: DirectoryPage, now: Date): NewStudents {
  const since = (days: number) =>
    page.rows.filter((row) => Date.parse(row.createdAt) >= now.getTime() - days * DAY_MS);
  const week = since(7);
  const month = since(30);
  const more = (rows: readonly unknown[]) =>
    rows.length === page.rows.length && page.total > page.rows.length;
  return {
    week: week.length,
    month: month.length,
    weekMore: more(week),
    monthMore: more(month),
    latest: month.slice(0, 3).map((row) => ({
      id: row.userId,
      name: row.fullName ?? row.alias,
      createdAt: row.createdAt,
    })),
  };
}

/** El conteo de la base ya viene completo y sin las migradas */
export function newStudentsFromCount(count: NewStudentsCount): NewStudents {
  return {
    week: count.week,
    month: count.month,
    weekMore: false,
    monthMore: false,
    latest: count.latest.slice(0, 3),
    migrated: { week: count.weekMigrated, month: count.monthMigrated },
  };
}

/**
 * Los alumnos nuevos sin las cuentas migradas, con admin_new_students. Si el servidor todavía no la tiene, cuenta como
 * antes con la primera página de alumnos de Personas
 */
export async function readNewStudentsCard(
  counted: () => Promise<NewStudentsRead>,
  listed: () => Promise<PeopleResult<DirectoryPage>>,
  now: Date,
): Promise<HomeResult<NewStudents>> {
  const count = await counted();
  if (count.ok) return { ok: true, value: newStudentsFromCount(count.value) };
  if (count.reason !== 'unavailable') return { ok: false };
  const page = await listed();
  return page.ok ? { ok: true, value: newStudentsOf(page.value, now) } : { ok: false };
}

export interface TopSellers {
  orders: number;
  /** La lista llegó topada, así que la cuenta es sobre las más recientes */
  capped: boolean;
  rows: readonly { key: string; title: string | null; orders: number; incomeMxn: number }[];
}

/** El buscador también trae las creadas en el periodo, así que aquí se dejan solo las que se pagaron en él */
export function topSellersOf(
  rows: readonly FoundOrder[],
  total: number,
  since: string,
): TopSellers {
  const paid = rows.filter(
    (row) => row.paidAt !== null && todayInMerida(new Date(row.paidAt)) >= since,
  );
  const groups = new Map<
    string,
    { key: string; title: string | null; orders: number; incomeMxn: number }
  >();
  for (const row of paid) {
    const key = `${row.kind}|${row.title ?? ''}`;
    const group = groups.get(key) ?? { key, title: row.title, orders: 0, incomeMxn: 0 };
    group.orders += 1;
    group.incomeMxn += row.chargedMxn;
    groups.set(key, group);
  }
  return {
    orders: paid.length,
    capped: rows.length < total,
    rows: [...groups.values()]
      .sort((a, b) => b.orders - a.orders || b.incomeMxn - a.incomeMxn)
      .slice(0, TOP_ROWS),
  };
}

export interface VideoCounts {
  failed: number;
  review: number;
  processing: number;
}

export function videoCountsOf(moves: readonly VideoMove[]): VideoCounts {
  const count = (job: VideoMove['job']) => moves.filter((move) => move.job === job).length;
  return { failed: count('failed'), review: count('review'), processing: count('processing') };
}

export interface ErrorCounts {
  times: number;
  kinds: number;
  more: boolean;
  lastSeen: string | null;
}

export function errorCountsOf(rows: readonly ClientErrorRow[], now: Date): ErrorCounts {
  const recent = rows.filter((row) => Date.parse(row.last_seen) >= now.getTime() - 7 * DAY_MS);
  return {
    times: recent.reduce((sum, row) => sum + row.occurrences, 0),
    kinds: new Set(recent.map((row) => row.fingerprint)).size,
    more: recent.length >= CLIENT_ERROR_ROWS,
    // Llegan del más reciente al más viejo
    lastSeen: recent[0]?.last_seen ?? null,
  };
}

export interface AdminHomeReaders {
  glance: () => Promise<HomeResult<Glance>>;
  pending: () => Promise<HomeResult<PendingOrders>>;
  students: () => Promise<HomeResult<NewStudents>>;
  top: () => Promise<HomeResult<TopSellers>>;
  videos: () => Promise<HomeResult<VideoCounts>>;
  errors: () => Promise<HomeResult<ErrorCounts>>;
  /** Solicitudes para eliminar un curso que esperan respuesta */
  deletions: () => Promise<HomeResult<number>>;
}

const search = async (filters: Partial<OrderSearchFilters>) =>
  orderSearchApi.search({ ...NO_ORDER_FILTERS, ...filters }, { limit: ORDERS_MAX, offset: 0 });

/** Un servidor sin la función todavía no es una falla */
const failed = (result: { reason: string }): HomeResult<never> => ({
  ok: false,
  missing: result.reason === 'unavailable',
});

export async function readGlance(sales: SalesInsightsApi): Promise<HomeResult<Glance>> {
  const series = await sales.series('1M');
  return series.ok ? { ok: true, value: glanceOf(series.value) } : { ok: false };
}

/** Con la bandera courseDeletion apagada no pide nada y cuenta cero */
export async function readDeletionRequests(
  api: Pick<CourseDeletionApi, 'list'> = courseDeletionApi,
  enabled = isFeatureEnabled('courseDeletion'),
): Promise<HomeResult<number>> {
  if (!enabled) return { ok: true, value: 0 };
  const found = await api.list();
  return found.ok ? { ok: true, value: found.value.pending.length } : failed(found);
}

export const adminHomeReaders: AdminHomeReaders = {
  glance: () => readGlance(salesInsightsApi),
  pending: async () => {
    const found = await search({ status: 'pending' });
    return found.ok
      ? { ok: true, value: pendingOf(found.value.rows, found.value.total) }
      : failed(found);
  },
  students: () =>
    readNewStudentsCard(
      async () => {
        const cloud = await loadCloud();
        return cloud ? readNewStudents(cloud) : { ok: false, reason: 'failed' };
      },
      () => directoryApi.list({ query: '', filter: 'student', page: 0, pageSize: PEOPLE_MAX }),
      new Date(),
    ),
  top: async () => {
    const since = todayInMerida(new Date(Date.now() - 29 * DAY_MS));
    const found = await search({ status: 'paid', from: since });
    return found.ok
      ? { ok: true, value: topSellersOf(found.value.rows, found.value.total, since) }
      : failed(found);
  },
  videos: async () => {
    const moves = await videoMovesApi.list();
    return moves.ok ? { ok: true, value: videoCountsOf(moves.value) } : failed(moves);
  },
  errors: async () => {
    const cloud = await loadCloud();
    const rows = cloud ? await fetchClientErrors(cloud) : null;
    return rows ? { ok: true, value: errorCountsOf(rows, new Date()) } : { ok: false };
  },
  deletions: () => readDeletionRequests(),
};
