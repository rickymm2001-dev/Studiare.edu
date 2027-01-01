// Cómo se escribe cada renglón y cada cambio de la tabla de precios
import type { ApprovalReply } from '@/data/admin/approval/types';
import { t } from '@/i18n/es-MX';
import { text } from '../courseAdminState';
import {
  goesOnSale,
  type PriceChange,
  type PriceRow,
  type PriceWarning,
  type SumDetail,
} from './pricesModel';

const copy = text.prices;
const mxn = (value: number) => t.billing.price(value);

export const rowName = (row: PriceRow): string =>
  row.kind === 'subject' ? copy.wholeCourse : row.title;

/** Qué clases dejó fuera la suma, o null si entran todas */
export function sumNote({ total, counted, samples, hidden, drafts }: SumDetail): string | null {
  if (total === counted) return null;
  const out = [
    samples > 0 ? copy.sum.samples(samples) : null,
    hidden > 0 ? copy.sum.hidden(hidden) : null,
    drafts > 0 ? copy.sum.drafts(drafts) : null,
  ].filter((part): part is string => part !== null);
  return copy.sum.note(counted, total, out);
}

/** Lo que hace el botón de sumar, o por qué no puede */
export function sumHint({ amountMxn, counted, missing }: SumDetail): string {
  if (amountMxn !== null) return copy.sum.use(mxn(amountMxn));
  return counted === 0 ? copy.sum.none : copy.sum.missing(missing);
}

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

/** Lo que quedó después de aprobar. Cuántas se publicaron y cuáles siguen pendientes por falta de precio */
export function approvalNote(
  name: string,
  { approved, missingPrice }: ApprovalReply,
): { kind: 'ok' | 'error'; text: string } {
  const missing = missingPrice.map((lesson) => lesson.title);
  const done = approved > 0 || missing.length === 0;
  return {
    kind: missing.length > 0 ? 'error' : 'ok',
    text: [
      done ? copy.approved(name, approved) : null,
      missing.length > 0 ? copy.approveMissing(missing) : null,
    ]
      .filter(Boolean)
      .join(' '),
  };
}
