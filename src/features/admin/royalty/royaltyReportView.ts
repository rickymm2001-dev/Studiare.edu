// Lo que la tarjeta de regalías necesita sin React. Los meses que se pueden pedir, las tasas tecleadas y el archivo para el
// contador. El CSV sigue el patrón del de compras (ordersCsv). Cada celda pasa por csvCell y los montos van como número,
// sin signo de pesos
import {
  TAX_MAX_PCT,
  type RoyaltyReport,
  type RoyaltyReportRow,
  type RoyaltySteps,
  type RoyaltyTaxChange,
  type RoyaltyTaxes,
} from '@/data/admin/royalty/royaltyReport';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { todayInMerida } from '../courseAdminDates';
import { csvCell } from '../csvCell';

const text = royaltyTaxesText.report;
const names = royaltyTaxesText.steps;

/** Los pasos de la cuenta con su nombre, en orden. La tabla y el archivo salen de aquí */
export const MONEY_STEPS = [
  { id: 'grossMxn', name: names.gross },
  { id: 'ivaMxn', name: names.iva },
  { id: 'netOfIvaMxn', name: names.netOfIva },
  { id: 'refundedMxn', name: names.refunded },
  { id: 'commissionMxn', name: names.commission },
  { id: 'royaltyBaseMxn', name: names.royaltyBase },
  { id: 'royaltyMxn', name: names.royalty },
  { id: 'balanceMxn', name: names.balance },
  { id: 'isrWithholdingMxn', name: names.isrWithholding },
  { id: 'ivaWithholdingMxn', name: names.ivaWithholding },
] as const satisfies readonly { id: keyof RoyaltySteps; name: string }[];

/** El primer día de los últimos meses, del actual hacia atrás, AAAA-MM-01 */
export function recentMonths(count: number, now: Date = new Date()): string[] {
  const [year = 0, month = 1] = todayInMerida(now).split('-').map(Number);
  return Array.from({ length: count }, (_, back) =>
    new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 10),
  );
}

/** El primer día del mes actual y de los que siguen. La base acepta una tasa hasta doce meses adelante */
export function comingMonths(count: number, now: Date = new Date()): string[] {
  const [year = 0, month = 1] = todayInMerida(now).split('-').map(Number);
  return Array.from({ length: count }, (_, ahead) =>
    new Date(Date.UTC(year, month - 1 + ahead, 1)).toISOString().slice(0, 10),
  );
}

/** El cambio que vale en ese mes. El historial viene del más tarde al primero */
export const taxesAt = (
  history: readonly RoyaltyTaxChange[],
  month: string,
): RoyaltyTaxChange | null =>
  history.find((change) => change.since === null || change.since <= month) ?? null;

export const rowName = (row: RoyaltyReportRow): string =>
  row.instructorId === null ? text.unassigned : (row.name ?? text.noName);

/** Una tasa tecleada, con punto o coma. null si no sirve */
export function readPct(raw: string): number | null {
  const clean = raw.trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,4})?$/.test(clean)) return null;
  const value = Number(clean);
  return value <= TAX_MAX_PCT ? value : null;
}

export const sameTaxes = (a: RoyaltyTaxes, b: RoyaltyTaxes): boolean =>
  a.ivaPct === b.ivaPct &&
  a.isrWithholdingPct === b.isrWithholdingPct &&
  a.ivaWithholdingPct === b.ivaWithholdingPct;

/** El mes entero en un archivo, con un renglón por instructor y el total al final */
export function buildRoyaltyCsv(report: RoyaltyReport): string {
  const month = report.month.slice(0, 7);
  const { taxes } = report;
  const line = (name: string, courses: string, row: RoyaltySteps): (string | number)[] => [
    month,
    name,
    courses,
    row.orders,
    ...MONEY_STEPS.map((step) => row[step.id]),
    taxes.ivaPct,
    taxes.isrWithholdingPct,
    taxes.ivaWithholdingPct,
  ];
  const lines: (readonly (string | number)[])[] = [
    [
      text.csvHeaders.month,
      text.instructor,
      text.courses,
      names.orders,
      ...MONEY_STEPS.map((step) => step.name),
      text.csvHeaders.ivaPct,
      text.csvHeaders.isrPct,
      text.csvHeaders.ivaWithholdingPct,
    ],
    ...report.rows.map((row) => line(rowName(row), row.courses.join('; '), row)),
    line(text.total, '', report.total),
  ];
  return `${lines.map((cells) => cells.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
