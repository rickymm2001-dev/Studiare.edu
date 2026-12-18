// Las piezas de la caja Tu carrito, compartidas por la ficha de un curso y por /carrito (láminas 3 a 6 y 8 del PPT de
// vistas que Ricardo editó el 16 de diciembre de 2026). La banda marino con el lema y la raya del cielo, el título con
// el carrito, la tabla de lo que lleva con los renglones Gratis del seguimiento, el mensaje del seguimiento, el total
// con puntos guía y la lista Incluye. Solo presentación. Los importes de la tabla son los del catálogo, informativos, y
// el total que se cobra lo da el servidor en /carrito
import { Check, ShoppingCart } from 'lucide-react';
import type { ReactNode } from 'react';
import type { CartSupportNote } from '@/features/support/cartNote';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { cn } from '@/ui/cn';
import type { CartSummaryRow } from '@/features/catalog/next/CourseScreenModel';

const text = courseDetailLaneText.cart;
const price = (mxn: number): string => t.billing.price(mxn);

/** La letra de la tabla, 12.4 px con renglón de 15 px */
export const cartTableText = 'text-[0.775rem] leading-[0.9375rem]';
/** Puntos guía del total. Puntos suspensivos de texto, como en la lámina */
const LEADER = '…'.repeat(80);

const rowLabel = (row: CartSummaryRow): string => {
  if (row.courseTitle === null || row.kind === null) return text.unknownRow;
  // Una sola clase o unidad se nombra a sí misma. Con varias va el curso y el tipo, como en la lámina
  return row.itemTitle !== null
    ? text.row(row.itemTitle, text.kindOne[row.kind])
    : text.row(row.courseTitle, text.kinds[row.kind]);
};

/** La caja con su banda, su raya y su título. El contenido va dentro */
export function CartPanel({
  headingId,
  className,
  children,
}: {
  headingId: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col', className)}>
      {/* El marino de la marca con texto blanco pasa de 4.5 a 1 de sobra. Debajo va la raya del cielo */}
      <p className="m-0 flex min-h-[41.8px] items-center justify-center bg-primary px-4 py-2 text-center text-[0.9167rem] leading-tight font-bold text-primary-fg">
        {text.banner}
      </p>
      <div aria-hidden className="h-[6px] bg-[#0c69a6]" />
      <div className="flex flex-col rounded-b-[45px] border border-t-0 border-line bg-surface px-5 pt-[36.8px] pb-[20.3px] shadow-card lg:ps-[36.3px] lg:pe-[29.9px]">
        <h2
          id={headingId}
          className="m-0 flex items-center gap-[5.1px] text-[1rem] leading-[1.0625rem] font-extrabold tracking-[-0.44px] text-heading lg:-ms-[2.9px]"
        >
          <ShoppingCart
            aria-hidden
            strokeWidth={1.82}
            className="size-[22px] shrink-0 text-primary-ink"
          />
          {text.title}
        </h2>
        {children}
      </div>
    </div>
  );
}

/** La tabla de lo que lleva, con los renglones Gratis del seguimiento al final */
export function CartTable({
  headingId,
  rows,
  notes,
}: {
  headingId: string;
  rows: readonly CartSummaryRow[];
  notes: readonly CartSupportNote[];
}) {
  const many = notes.length > 1;
  const perks = notes.flatMap((note) => {
    const label = (perk: string) => (many ? text.perks.of(perk, note.subjectTitle) : perk);
    return [
      { key: `${note.subjectId}:whatsapp`, label: label(text.perks.whatsapp) },
      ...(note.tier === 'group'
        ? [{ key: `${note.subjectId}:live`, label: label(text.perks.live) }]
        : []),
    ];
  });
  return (
    <table
      aria-labelledby={headingId}
      className={cn('mt-[18.4px] w-full border-collapse text-fg', cartTableText)}
    >
      <colgroup>
        <col />
        <col className="w-[64.3px]" />
        <col className="w-[71.7px]" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="py-[4.5px] ps-[9.6px] text-left font-normal">
            {text.columns.item}
          </th>
          <th scope="col" className="py-[4.5px] text-center font-normal">
            {text.columns.quantity}
          </th>
          <th scope="col" className="py-[4.5px] text-right font-normal">
            {text.columns.amount}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} data-cart-row={row.key}>
            <th
              scope="row"
              className="py-[4.75px] ps-[9.6px] pe-2 text-left font-normal break-words"
            >
              {rowLabel(row)}
            </th>
            <td className="py-[4.75px] text-center align-top">{row.quantity}</td>
            <td className="py-[4.75px] text-right align-top whitespace-nowrap">
              {row.amountMxn !== null ? (
                price(row.amountMxn)
              ) : (
                <>
                  <span aria-hidden>—</span>
                  <span className="sr-only">{text.unknownAmount}</span>
                </>
              )}
            </td>
          </tr>
        ))}
        {perks.map((perk) => (
          <tr key={perk.key} data-cart-perk={perk.key}>
            <th
              scope="row"
              className="py-[4.75px] ps-[9.6px] pe-2 text-left font-normal break-words"
            >
              {perk.label}
            </th>
            <td className="py-[4.75px] text-center align-top">{text.perks.quantity}</td>
            <td className="py-[4.75px] text-right align-top whitespace-nowrap">
              {text.perks.free}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** El mensaje del seguimiento, en azul, uno por curso */
export function CartSupportMessages({ notes }: { notes: readonly CartSupportNote[] }) {
  // Un curso sin sesión en vivo no trae mensaje. Sus renglones Gratis ya dicen lo que incluye
  const shown = notes.flatMap((note) => (note.message ? [{ ...note, message: note.message }] : []));
  if (shown.length === 0) return null;
  const many = notes.length > 1;
  return (
    <div data-cart-support="" className="mt-[18px] flex flex-col gap-2">
      {shown.map((note) => {
        const message =
          note.message.kind === 'full'
            ? text.support.full
            : note.message.kind === 'group'
              ? text.support.group(note.message.savedLessons)
              : text.support.whatsapp(note.message.missingLessons);
        return (
          <p
            key={note.subjectId}
            className="m-0 text-[0.75rem] leading-[0.9375rem] font-semibold text-primary-ink"
          >
            {many ? text.support.of(note.subjectTitle, message) : message}
          </p>
        );
      })}
    </div>
  );
}

/** El total con sus puntos guía y la nota de impuestos */
export function CartTotal({ amountMxn, className }: { amountMxn: number; className?: string }) {
  return (
    <>
      <p
        data-cart-total=""
        className={cn(
          'm-0 flex items-baseline text-[1rem] leading-[1.0625rem] font-extrabold tracking-[-0.44px] text-heading',
          className,
        )}
      >
        <span>{text.total}</span>
        <span
          aria-hidden
          className="mx-[0.28em] min-w-3 flex-1 overflow-hidden whitespace-nowrap select-none"
        >
          {LEADER}
        </span>
        <span className="whitespace-nowrap">{price(amountMxn)}</span>
      </p>
      {/* El gris claro de la lámina queda en 2.4 a 1. Va en el gris de texto, que sí pasa */}
      <p className="m-0 mt-px text-right text-xs leading-[1.0625rem] text-fg-muted">{text.taxes}</p>
    </>
  );
}

/** Incluye, con la lista de beneficios */
export function CartIncludes({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col gap-[9px]', className)}>
      <p className="m-0 text-xs leading-[0.9375rem] text-heading lg:-ms-[2.8px]">
        {text.includesTitle}
      </p>
      <ul
        aria-label={text.benefitsLabel}
        className="m-0 flex list-none flex-col gap-[2.1px] p-0 text-sm leading-[0.9375rem] text-fg"
      >
        {contentLaneText.store.includes.map((benefit) => (
          <li key={benefit} className="flex items-start gap-[9px] lg:-ms-[2.8px]">
            <span aria-hidden className="flex h-[0.9375rem] shrink-0 items-center text-primary-ink">
              <Check strokeWidth={1.78} className="size-[18px] translate-y-px" />
            </span>
            {benefit}
          </li>
        ))}
      </ul>
    </div>
  );
}
