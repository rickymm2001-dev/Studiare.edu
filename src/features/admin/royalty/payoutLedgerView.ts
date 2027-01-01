// Lo que se decide en Pagos a instructores, sin React. Si el mes que se ve se puede cerrar, el monto y la fecha de un pago
// y qué pago se puede anular. La base vuelve a revisar todo, esto solo evita mandar algo que va a rechazar
import { parseMoneyInput } from '@/data/admin/courses/money';
import type { LedgerPayout, PayoutLedger } from '@/data/admin/royalty/payoutLedger';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { monthLabel } from '../commissionMonths';

const ledgerText = royaltyTaxesText.ledger;

/** El primer día que acepta la base en un pago */
const FIRST_DAY = '2020-01-01';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type CloseState =
  | { kind: 'open' }
  /** El mes de hoy o uno que viene. Se cierra cuando termine */
  | { kind: 'not_yet' }
  | { kind: 'closed' }
  /** Falta cerrar uno de antes */
  | { kind: 'in_order'; next: string };

/** Si el mes que se ve (AAAA-MM-01) se puede cerrar. Los meses se cierran en orden y el primero puede ser cualquiera */
export function closeStateOf(
  ledger: Pick<PayoutLedger, 'currentMonth' | 'closedThrough' | 'nextMonth'>,
  month: string,
): CloseState {
  if (month >= ledger.currentMonth) return { kind: 'not_yet' };
  if (ledger.closedThrough !== null && month <= ledger.closedThrough) return { kind: 'closed' };
  if (ledger.nextMonth !== null && month !== ledger.nextMonth) {
    return { kind: 'in_order', next: ledger.nextMonth };
  }
  return { kind: 'open' };
}

export const ledgerName = (name: string | null): string => name ?? royaltyTaxesText.ledger.noName;

/** El monto tecleado de un pago. null si no es un monto válido o pasa de lo pendiente */
export function readPayoutAmount(typed: string, pendingMxn: number): number | null {
  const value = parseMoneyInput(typed);
  if (value === null) return null;
  return Math.round(value * 100) > Math.round(pendingMxn * 100) ? null : value;
}

/** Lo pendiente como se teclea, con punto y dos decimales */
export const typedAmount = (value: number): string => value.toFixed(2);

/** El día de la transferencia, de 2020 a hoy */
export const isPaidOnAllowed = (day: string, today: string): boolean =>
  DAY.test(day) && day >= FIRST_DAY && day <= today;

/** Solo un pago que no está anulado. Una anulación no se anula */
export const canVoid = (payout: LedgerPayout): boolean =>
  payout.correctsId === null && !payout.voided;

/** Por qué un mes no se puede cerrar todavía, o que ya se cerró */
export const whyNot = (status: Exclude<CloseState, { kind: 'open' }>): string =>
  status.kind === 'not_yet'
    ? ledgerText.notYet
    : status.kind === 'closed'
      ? ledgerText.alreadyClosed
      : ledgerText.inOrder(monthLabel(status.next));
