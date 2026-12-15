// Cómo se escribe cada renglón y cada cambio de la tabla de precios
import { t } from '@/i18n/es-MX';
import { text } from '../courseAdminState';
import { goesOnSale, type PriceChange, type PriceRow, type PriceWarning } from './pricesModel';

const copy = text.prices;
const mxn = (value: number) => t.billing.price(value);

export const rowName = (row: PriceRow): string =>
  row.kind === 'subject' ? copy.wholeCourse : row.title;

/** Lo que cambia, de cuánto a cuánto y con cuántos meses queda */
export function changeText({ row, amountMxn, months }: PriceChange): string {
  return [
    amountMxn === null
      ? null
      : row.currentMxn === null
        ? copy.changeNew(mxn(amountMxn))
        : copy.changeFromTo(mxn(row.currentMxn), mxn(amountMxn)),
    months === null ? null : copy.changeMonths(months),
  ]
    .filter(Boolean)
    .join(' • ');
}

/** Qué pasa en la tienda con lo que se guarda, cuando no es solo cambiar el precio */
export function changeTag({ row, amountMxn }: PriceChange): string | null {
  if (amountMxn === null) return null;
  if (row.status === 'pending') return copy.tags.pending;
  if (row.status !== 'published') return copy.tags.draft;
  if (goesOnSale(row)) return copy.tags.newSale;
  if (row.product?.visible === false) return copy.tags.stillHidden;
  return null;
}

export function warningText(warning: PriceWarning): string {
  switch (warning.kind) {
    case 'bigChange':
      return copy.warn.bigChange(mxn(warning.before));
    case 'moreThanLessons':
      return copy.warn.moreThanLessons(mxn(warning.sum));
    case 'saving':
      return copy.warn.saving(mxn(warning.amount));
    case 'cheaperThanUnit':
      return copy.warn.cheaperThanUnit(warning.name, mxn(warning.amount));
    case 'farFromLessons':
      return copy.warn.farFromLessons(mxn(warning.typical));
  }
}
