// El CSV del buscador de compras. Se arma en el navegador con lo que devuelve admin_search_orders, pidiendo todas las
// páginas de la misma búsqueda. La marca de orden de bytes para Excel la pone downloadTextFile al bajarlo. Cada celda pasa
// por csvCell, que va entre comillas y le pone un apóstrofo a lo que empieza con = + - @, porque el alias lo escribe cada
// alumno y una hoja de cálculo no debe leerlo como fórmula. Los montos van como número, sin signo de pesos, y las
// fechas en la hora de la app. Sin React
import type {
  FoundOrder,
  OrderSearchApi,
  OrderSearchFilters,
  OrderSearchResult,
} from '@/data/admin/orders/types';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { csvCell } from './csvCell';

const text = panelsLaneText.courseAdmin.orders;

/** Lo que la base da por llamada, y el tope de lo que se baja de una vez para no colgar el navegador */
export const EXPORT_PAGE_SIZE = 1000;
export const EXPORT_MAX_ROWS = 10_000;

// Día y hora en la zona de la app, como AAAA-MM-DD HH:MM, que una hoja de cálculo ordena y lee como fecha
const stamp = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'America/Merida',
});
const localStamp = (iso: string | null): string =>
  iso === null ? '' : stamp.format(new Date(iso));

const label = (map: Record<string, string>, key: string | null): string =>
  key === null ? '' : (map[key] ?? key);

/** Los créditos cubrieron toda la compra, así que ninguna pasarela cobró */
const withCredits = (order: FoundOrder): boolean =>
  order.chargedMxn === 0 && order.creditsAppliedMxn > 0;

export function buildOrdersCsv(rows: readonly FoundOrder[]): string {
  const lines: (readonly (string | number | null)[])[] = [
    text.exportCsv.headers,
    ...rows.map((order) => [
      localStamp(order.createdAt),
      localStamp(order.paidAt),
      order.alias,
      order.email,
      order.title,
      label(text.kinds, order.kind),
      order.listPriceMxn,
      order.creditsAppliedMxn,
      order.discountMxn,
      order.chargedMxn,
      order.couponCode,
      withCredits(order) ? text.creditsMethod : label(text.methods, order.method),
      withCredits(order) ? '' : label(text.detail.providers, order.provider),
      text.statuses[order.status],
      order.incidentCount,
      order.id,
      order.checkoutId,
    ]),
  ];
  return `${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export interface CollectedOrders {
  rows: FoundOrder[];
  /** Cuántas compras cumplen la búsqueda. Mayor que rows.length si se llegó al tope */
  total: number;
}

/** Todas las compras de una búsqueda, página por página, hasta el tope. Si una página falla, falla todo */
export async function collectOrders(
  search: OrderSearchApi['search'],
  filters: OrderSearchFilters,
): Promise<OrderSearchResult<CollectedOrders>> {
  const rows: FoundOrder[] = [];
  let total = 0;
  while (rows.length < EXPORT_MAX_ROWS) {
    const page = await search(filters, { limit: EXPORT_PAGE_SIZE, offset: rows.length });
    if (!page.ok) return page;
    total = page.value.total;
    rows.push(...page.value.rows);
    if (page.value.rows.length === 0 || rows.length >= total) break;
  }
  return { ok: true, value: { rows: rows.slice(0, EXPORT_MAX_ROWS), total } };
}
