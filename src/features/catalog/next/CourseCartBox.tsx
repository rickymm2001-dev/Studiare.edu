// La caja Tu carrito de la ficha nueva de un curso (lámina 20 del rediseño de Ricardo) y su barra fija del teléfono.
// Banda de color con el lema, la raya marino, la tabla de lo que hay en el carrito agrupado por curso y tipo, el total,
// los beneficios, el botón Ir a pagar y la nota de devolución. El carrito guarda ids en este dispositivo y los importes
// se calculan con los precios del catálogo ya cargado. Son informativos, el total definitivo, con cupón y lo que el
// servidor rechace, sale en /carrito. Aquí no se cobra ni se elige la forma de pago
import { Check, ShoppingCart } from 'lucide-react';
import { Link } from 'react-router';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { CART_MAX_LINES } from '@/data/commerce/cartStore';
import { useCartIds } from '@/features/cart/useCart';
import { t } from '@/i18n/es-MX';
import { cartLaneText } from '@/i18n/lanes/cart';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { summarizeCart, type CartSummaryRow, type ProductIndex } from './CourseScreenModel';

const text = courseDetailLaneText.cart;
const price = (mxn: number): string => t.billing.price(mxn);

/** La letra de la tabla, 12.4 px con renglón de 15 px */
const tableText = 'text-[0.775rem] leading-[0.9375rem]';
/** Puntos guía del total. Puntos suspensivos de texto, como en la lámina */
const LEADER = '…'.repeat(80);

const rowLabel = (row: CartSummaryRow): string =>
  row.courseTitle !== null && row.kind !== null
    ? text.row(row.courseTitle, text.kinds[row.kind])
    : text.unknownRow;

export function CourseCartBox({ index, className }: { index: ProductIndex; className?: string }) {
  const ids = useCartIds();
  const summary = summarizeCart(ids, index);
  const empty = ids.length === 0;
  const full = ids.length >= CART_MAX_LINES;

  return (
    <aside
      aria-labelledby="tu-carrito"
      data-course-cart=""
      className={cn('flex min-w-0 flex-col', className)}
    >
      {/* El cielo del logo deja el texto blanco en 3.2 a 1. La banda usa el cielo más cercano que pasa 4.5 a 1 */}
      <p className="m-0 flex min-h-[41.8px] items-center justify-center bg-[#0b79c1] px-4 py-2 text-center text-[0.9167rem] leading-tight font-bold text-white">
        {text.banner}
      </p>
      <div aria-hidden className="h-[6px] bg-primary" />
      <div className="flex flex-col rounded-b-[45px] border border-t-0 border-line bg-surface px-5 pt-[36.8px] pb-[20.3px] shadow-card lg:ps-[36.3px] lg:pe-[29.9px]">
        <h2
          id="tu-carrito"
          className="m-0 flex items-center gap-[5.1px] text-[1rem] leading-[1.0625rem] font-extrabold tracking-[-0.44px] text-heading lg:-ms-[2.9px]"
        >
          <ShoppingCart
            aria-hidden
            strokeWidth={1.82}
            className="size-[22px] shrink-0 text-primary-ink"
          />
          {text.title}
        </h2>

        {empty ? (
          <p data-cart-empty="" className={cn('m-0 mt-[18.4px] min-h-[73.4px] text-fg', tableText)}>
            {text.empty}
          </p>
        ) : (
          <table
            aria-labelledby="tu-carrito"
            className={cn('mt-[18.4px] w-full border-collapse text-fg', tableText)}
          >
            <colgroup>
              <col />
              <col className="w-[64.3px]" />
              <col className="w-[71.7px]" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="py-[4.5px] ps-[9.6px] text-left font-bold">
                  {text.columns.item}
                </th>
                <th scope="col" className="py-[4.5px] text-center font-bold">
                  {text.columns.quantity}
                </th>
                <th scope="col" className="py-[4.5px] text-center font-bold">
                  {text.columns.amount}
                </th>
              </tr>
            </thead>
            <tbody>
              {summary.rows.map((row) => (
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
            </tbody>
          </table>
        )}

        {full ? (
          <p
            role="status"
            data-cart-full=""
            className="m-0 mt-3 rounded-lg bg-warning-soft p-3 text-sm text-warning"
          >
            {cartLaneText.add.full(CART_MAX_LINES)}
          </p>
        ) : null}

        <p
          data-cart-total=""
          className="m-0 mt-[21.9px] flex items-baseline text-[1rem] leading-[1.0625rem] font-extrabold tracking-[-0.44px] text-heading"
        >
          <span>{text.total}</span>
          <span
            aria-hidden
            className="mx-[0.28em] min-w-3 flex-1 overflow-hidden whitespace-nowrap select-none"
          >
            {LEADER}
          </span>
          <span className="whitespace-nowrap">{price(summary.totalMxn)}</span>
        </p>
        {/* El gris claro de la lámina queda en 2.4 a 1. Va en el gris de texto, que sí pasa */}
        <p className="m-0 mt-px text-right text-xs leading-[1.0625rem] text-fg-muted">
          {text.taxes}
        </p>

        <ul
          aria-label={text.benefitsLabel}
          className="m-0 mt-[23.2px] flex list-none flex-col gap-[2.1px] p-0 text-sm leading-[0.9375rem] text-fg"
        >
          {contentLaneText.store.includes.map((benefit) => (
            <li key={benefit} className="flex items-start gap-[9px] lg:-ms-[2.8px]">
              <span
                aria-hidden
                className="flex h-[0.9375rem] shrink-0 items-center text-primary-ink"
              >
                <Check strokeWidth={1.78} className="size-[18px] translate-y-px" />
              </span>
              {benefit}
            </li>
          ))}
        </ul>

        <div className="mt-[27.6px] flex flex-col">
          {empty ? (
            <Button type="button" disabled>
              {text.pay}
            </Button>
          ) : (
            <Button asChild>
              <Link to={cartLaneText.paths.cart}>{text.pay}</Link>
            </Button>
          )}
        </div>

        <p className="m-0 mx-auto mt-[29.2px] max-w-[280.1px] text-xs leading-[0.9375rem] text-fg-muted">
          {cartLaneText.pay.refundNote}{' '}
          <Link to={LEGAL_REFUNDS_PATH} className="rounded-sm underline underline-offset-2">
            {cartLaneText.pay.refundLink}
          </Link>
        </p>
      </div>
    </aside>
  );
}

/** Barra fija del teléfono, con el total y el botón, cuando hay algo en el carrito. En computadora no existe */
export function CourseCartBar({ index, aboveNav }: { index: ProductIndex; aboveNav: boolean }) {
  const ids = useCartIds();
  if (ids.length === 0) return null;
  const summary = summarizeCart(ids, index);
  return (
    <div
      role="region"
      aria-label={text.mobileBarLabel}
      data-course-cart-bar=""
      className={cn(
        'fixed inset-x-0 z-30 flex items-center justify-between gap-4 border-t border-line bg-surface px-5 py-3 shadow-nav lg:hidden',
        aboveNav ? 'bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom))]' : 'bottom-0',
      )}
    >
      <p className="m-0 flex min-w-0 flex-col">
        <span className="text-xs text-fg-muted">{text.total}</span>
        <span className="text-xl font-extrabold tracking-[-0.44px] text-heading">
          {price(summary.totalMxn)}
        </span>
      </p>
      <Button asChild>
        <Link to={cartLaneText.paths.cart}>{text.pay}</Link>
      </Button>
    </div>
  );
}
