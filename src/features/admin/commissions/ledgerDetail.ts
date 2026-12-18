// Lo que explica cada renglón del libro de comisiones, sin React. Solo usa lo que el libro guardó
import type { LedgerEntry } from '@/data/admin/commissions/commissionsApi';
import { formatMxn } from '@/data/admin/courses/money';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { showDate } from '../courseAdminDates';

const copy = adminSettingsText.ledger;
// Un nivel o un motivo que esta versión no conoce sale con su nombre del servidor
const levels: Readonly<Record<string, string>> = copy.levels;
const reasons: Readonly<Record<string, string>> = copy.reasons;

/** Lo que explica un renglón, con los datos que el libro guardó */
export function ledgerDetail(row: LedgerEntry): string[] {
  const lines: string[] = [];
  if (row.kind === 'accrual') {
    if (row.level !== null && row.pct !== null && row.baseMxn !== null) {
      lines.push(
        copy.accrual(levels[row.level] ?? row.level, String(row.pct), formatMxn(row.baseMxn)),
      );
    }
    if (row.availableAt !== null) lines.push(copy.availableOn(showDate(row.availableAt)));
  }
  if (row.kind === 'reversal' && row.reason !== null) {
    lines.push(reasons[row.reason] ?? row.reason);
  }
  if (row.kind === 'payout' && row.reference !== null) lines.push(copy.reference(row.reference));
  return lines;
}
