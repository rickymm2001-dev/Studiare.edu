// Las piezas de la caja Tu carrito, compartidas por la ficha de un curso y por /carrito (láminas 3 a 6 y 8 del PPT de
// vistas que Ricardo editó el 16 de diciembre de 2026). El 28 de diciembre la dejó en una sola tarjeta de orillas
// redondas, sin la banda marino. El título con el carrito, la tabla de lo que lleva con los renglones Gratis del seguimiento, el mensaje del seguimiento, el total
// con puntos guía y la lista Incluye. Solo presentación. Los importes de la tabla son los del catálogo, informativos, y
// el total que se cobra lo da el servidor en /carrito
import { Check, ShoppingCart } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import type { CartSupportNote } from '@/features/support/cartNote';
import { t } from '@/i18n/es-MX';
import { cartLaneText } from '@/i18n/lanes/cart';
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

/** La tarjeta con su título. El contenido va dentro */
export function CartPanel({
  headingId,
  titleHidden = false,
  className,
  children,
}: {
  headingId: string;
  /** El título solo para el lector de pantalla, donde la vista ya se llama Tu carrito */
  titleHidden?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col rounded-[1.2rem] border border-line bg-surface px-[1.275rem] pt-6 pb-6',
        className,
      )}
    >
      <h2
        id={headingId}
        className={
          titleHidden
            ? 'sr-only'
            : 'm-0 flex items-center gap-2.5 text-[1rem] leading-[1.0625rem] font-extrabold tracking-[-0.44px] text-heading'
        }
      >
        {titleHidden ? null : (
          <ShoppingCart
            aria-hidden
            strokeWidth={1.82}
            className="size-[22px] shrink-0 text-primary-ink"
          />
        )}
        {text.title}
      </h2>
      {children}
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
      className={cn('mt-3 w-full border-collapse text-fg', cartTableText)}
    >
      <colgroup>
        <col className="w-[2.4rem]" />
        <col />
        <col className="w-[4.75rem]" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="py-[4.5px] text-left font-bold">
            {text.columns.quantity}
          </th>
          <th scope="col" className="py-[4.5px] ps-1 text-left font-bold">
            {text.columns.item}
          </th>
          <th scope="col" className="py-[4.5px] text-right font-bold">
            {text.columns.amount}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} data-cart-row={row.key}>
            <td className="py-[4.75px] pe-2 text-center align-top">{row.quantity}</td>
            <th scope="row" className="py-[4.75px] ps-1 pe-2 text-left font-normal break-words">
              {rowLabel(row)}
            </th>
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
            <td className="py-[4.75px] pe-2 text-center align-top">{text.perks.quantity}</td>
            <th scope="row" className="py-[4.75px] ps-1 pe-2 text-left font-normal break-words">
              {perk.label}
            </th>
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
    <div data-cart-support="" className="mt-4 flex flex-col gap-2">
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
            className="m-0 text-sm leading-snug font-semibold text-primary-ink"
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

/** Incluye, con la lista de beneficios. Los cuestionarios solo se dicen de un curso que sí los tiene */
export function CartIncludes({
  accessMonths,
  quizzes = false,
  className,
}: {
  /** El plazo de lo que lleva, o null si no se sabe o no es el mismo en todo */
  accessMonths: number | null;
  quizzes?: boolean;
  className?: string;
}) {
  const { includes, includesQuizzes } = contentLaneText.store;
  const benefits = [...includes(accessMonths), ...(quizzes ? [includesQuizzes] : [])];
  return (
    <div className={cn('flex flex-col gap-2.5', className)}>
      <p className="m-0 text-xs leading-[0.9375rem] text-heading">{text.includesTitle}</p>
      <ul
        aria-label={text.benefitsLabel}
        className="m-0 flex list-none flex-col gap-[0.3rem] p-0 text-xs leading-[0.9375rem] text-fg"
      >
        {benefits.map((benefit) => (
          <li key={benefit} className="flex items-start gap-[9px]">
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

/** La nota de devolución con el enlace a la política en su propio renglón (láminas 4 y 8) */
export function CartRefundNote({ className }: { className?: string }) {
  const { refundNote, refundLink } = cartLaneText.pay;
  return (
    <div
      className={cn(
        'flex flex-col items-start text-left text-sm leading-snug text-fg-muted',
        className,
      )}
    >
      <p className="m-0 text-pretty">{refundNote}</p>
      <Link
        to={LEGAL_REFUNDS_PATH}
        className="inline-flex min-h-6 items-center rounded-sm underline underline-offset-2 max-lg:min-h-touch"
      >
        {refundLink}
      </Link>
    </div>
  );
}
