// La caja Tu carrito de la ficha nueva de un curso (láminas 3 a 6 del PPT de vistas editado por Ricardo el 16 de
// diciembre de 2026) y su barra fija del teléfono. Banda marino con el lema, la raya del cielo, la tabla de lo que hay en
// el carrito agrupado por curso y tipo con los renglones Gratis del seguimiento, el mensaje del seguimiento, el total,
// Incluye con los beneficios, el botón Ir a pagar y la nota de devolución. Vacía no lleva total. El carrito guarda ids
// en este dispositivo y los importes se calculan con los precios del catálogo ya cargado. Son informativos, el total
// definitivo, con cupón y lo que el servidor rechace, sale en /carrito. Aquí no se cobra ni se elige la forma de pago
import { Link } from 'react-router';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { CART_MAX_LINES } from '@/data/commerce/cartStore';
import {
  CartIncludes,
  CartPanel,
  CartSupportMessages,
  CartTable,
  CartTotal,
  cartTableText,
} from '@/features/cart/CartPanel';
import { useCartIds } from '@/features/cart/useCart';
import type { CartSupportNote } from '@/features/support/cartNote';
import { t } from '@/i18n/es-MX';
import { cartLaneText } from '@/i18n/lanes/cart';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { summarizeCart, type ProductIndex } from './CourseScreenModel';

const text = courseDetailLaneText.cart;
const price = (mxn: number): string => t.billing.price(mxn);

export function CourseCartBox({
  index,
  notes = [],
  className,
}: {
  index: ProductIndex;
  /** Lo que dice el seguimiento de cada curso del carrito. Sin seguimiento va vacío */
  notes?: readonly CartSupportNote[];
  className?: string;
}) {
  const ids = useCartIds();
  const summary = summarizeCart(ids, index);
  const empty = ids.length === 0;
  const full = ids.length >= CART_MAX_LINES;

  return (
    <aside aria-labelledby="tu-carrito" data-course-cart="" className={cn('min-w-0', className)}>
      <CartPanel headingId="tu-carrito">
        {empty ? (
          <p data-cart-empty="" className={cn('m-0 mt-[18.4px] text-fg', cartTableText)}>
            {text.empty}
          </p>
        ) : (
          <>
            <CartTable headingId="tu-carrito" rows={summary.rows} notes={notes} />
            <CartSupportMessages notes={notes} />
          </>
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

        {empty ? null : <CartTotal amountMxn={summary.totalMxn} className="mt-[21.9px]" />}

        <CartIncludes className="mt-[18px]" />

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

        <p className="m-0 mx-auto mt-[14px] max-w-[280.1px] text-center text-xs leading-[0.9375rem] text-fg-muted">
          {cartLaneText.pay.refundNote}{' '}
          <Link to={LEGAL_REFUNDS_PATH} className="rounded-sm underline underline-offset-2">
            {cartLaneText.pay.refundLink}
          </Link>
        </p>
      </CartPanel>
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
