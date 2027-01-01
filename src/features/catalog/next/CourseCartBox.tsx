// La caja Tu carrito de la ficha nueva de un curso (láminas 3 a 6 del PPT de vistas editado por Ricardo el 16 de
// diciembre de 2026 y otra vez el 28) y su barra fija del teléfono. Una tarjeta con la tabla de lo que hay en
// el carrito agrupado por curso y tipo con los renglones Gratis del seguimiento, el mensaje del seguimiento, el total,
// Incluye con los beneficios, el botón Ir a pagar y la nota de devolución. Vacía no lleva total. El carrito guarda ids
// en este dispositivo y los importes se calculan con los precios del catálogo ya cargado. Son informativos, el total
// definitivo, con cupón y lo que el servidor rechace, sale en /carrito. Aquí no se cobra ni se elige la forma de pago
import { Link } from 'react-router';
import { CART_MAX_LINES } from '@/data/commerce/cartStore';
import {
  CartIncludes,
  CartPanel,
  CartRefundNote,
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
import { sharedAccessMonths, summarizeCart, type ProductIndex } from './CourseScreenModel';

const text = courseDetailLaneText.cart;
const price = (mxn: number): string => t.billing.price(mxn);

export function CourseCartBox({
  index,
  notes = [],
  quizzes = false,
  courseMonths = null,
  className,
}: {
  index: ProductIndex;
  /** Lo que dice el seguimiento de cada curso del carrito. Sin seguimiento va vacío */
  notes?: readonly CartSupportNote[];
  /** Si el curso de la ficha tiene cuestionarios publicados. Sin saberlo no se prometen */
  quizzes?: boolean;
  /** Los meses de acceso del curso de la ficha, para cuando el carrito va vacío. Con algo, cuenta lo que lleva */
  courseMonths?: number | null;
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
          <p data-cart-empty="" className={cn('m-0 mt-4 text-fg', cartTableText)}>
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

        <CartIncludes
          accessMonths={
            empty ? courseMonths : sharedAccessMonths(ids.map((id) => index.get(id.toLowerCase())))
          }
          quizzes={quizzes}
          className={cn('mt-[18px]', empty && 'max-lg:[&>ul]:grid max-lg:[&>ul]:grid-cols-2')}
        />

        {/* Vacío, en el teléfono solo queda Incluye. El botón apagado y la nota alargaban la página sin servir de nada */}
        <div className={cn('mt-5 flex flex-col', empty && 'max-lg:hidden')}>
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

        <CartRefundNote className={cn('mt-4', empty && 'max-lg:hidden')} />
      </CartPanel>
    </aside>
  );
}

/**
 * Barra fija del teléfono, con el total y el botón, cuando hay algo en el carrito. En computadora no existe. Con poca
 * altura tampoco, porque con el encabezado y el menú no dejaba ver la ficha. El total y el botón quedan en su lugar, en la
 * caja Tu carrito
 */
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
        'fixed inset-x-0 z-30 flex items-center justify-between gap-4 border-t border-line bg-surface px-5 py-3 shadow-nav lg:hidden [@media(max-height:500px)]:hidden',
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
