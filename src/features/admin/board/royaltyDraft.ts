// La regalía de la plataforma en el cajón de Configuración. Se teclea como texto y se revisa antes de guardar. Los nombres y
// los porcentajes solo viven en la base, aquí no hay ninguno
import type { RoyaltyShare } from '@/data/admin/sales/types';
import { adminBoardText } from '@/i18n/lanes/adminBoard';

const text = adminBoardText.royalty.errors;

export interface RoyaltyRow {
  label: string;
  pct: string;
}

export const EMPTY_ROW: RoyaltyRow = { label: '', pct: '' };
export const LABEL_MAX = 40;

export const toRows = (shares: readonly RoyaltyShare[]): RoyaltyRow[] =>
  shares.map((share) => ({ label: share.label, pct: String(share.pct) }));

const isEmpty = (row: RoyaltyRow) => row.label.trim() === '' && row.pct.trim() === '';

/** Las partes listas para guardar, o qué corregir. Un renglón vacío no cuenta */
export function readRoyalty(
  rows: readonly RoyaltyRow[],
): { ok: true; shares: RoyaltyShare[] } | { ok: false; error: string } {
  const shares: RoyaltyShare[] = [];
  for (const row of rows) {
    if (isEmpty(row)) continue;
    const label = row.label.trim();
    const raw = row.pct.trim().replace(',', '.');
    const pct = Number(raw);
    if (label === '') return { ok: false, error: text.label };
    if (raw === '' || !Number.isFinite(pct) || pct <= 0 || !/^\d+(\.\d{1,2})?$/.test(raw)) {
      return { ok: false, error: text.pct };
    }
    if (shares.some((share) => share.label.toLowerCase() === label.toLowerCase())) {
      return { ok: false, error: text.repeated };
    }
    shares.push({ label, pct });
  }
  // El servidor pide que sumen menos de 100, porque algo tiene que quedarle a la plataforma
  if (shares.reduce((sum, share) => sum + share.pct, 0) >= 100) {
    return { ok: false, error: text.total };
  }
  return { ok: true, shares };
}

/** Si lo tecleado es otra cosa que lo guardado. Mismo nombre y mismo número es lo mismo aunque se escriba 2.50 */
export function royaltyChanged(
  saved: readonly RoyaltyRow[],
  draft: readonly RoyaltyRow[],
): boolean {
  const key = (rows: readonly RoyaltyRow[]) =>
    JSON.stringify(
      rows
        .filter((row) => !isEmpty(row))
        .map((row) => [
          row.label.trim(),
          Number(row.pct.trim().replace(',', '.')) || row.pct.trim(),
        ]),
    );
  return key(saved) !== key(draft);
}

/** La suma de lo tecleado, para decirla. null si algún número no se entiende todavía */
export function royaltyTotal(rows: readonly RoyaltyRow[]): number | null {
  const read = readRoyalty(rows);
  if (!read.ok) return null;
  return Math.round(read.shares.reduce((sum, share) => sum + share.pct, 0) * 100) / 100;
}
