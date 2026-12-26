// La compra de la clase sola desde la clase con candado, con el carrito prendido (bandera courseCart). La clase se
// agrega al carrito y se paga ahí, donde se aplican el cupón y los créditos del alumno. Antes se pagaba con
// PurchasePanel, que abre el cobro sin cupón y sin créditos, así que quien tenía créditos pagaba completo. Va en el
// mismo marco que PurchasePanel, con el título y el precio, y en lugar del selector de pago lleva Agregar al carrito.
// Ya agregada, el botón pasa a ser Ver carrito, con En tu carrito y Quitar debajo.
//
// Si la unidad o el curso completo de la clase ya están en el carrito, la clase ya va incluida y no se ofrece agregarla.
// Se dice como en la ficha del curso (Incluida en la unidad, Incluida en el curso, de lessonState en
// CourseScreenModel.ts), con Ver carrito. Antes se podía agregar y el carrito la marcaba como traslape (cart_overlap)
import { Check, ShoppingCart } from 'lucide-react';
import { Link } from 'react-router';
import { AddToCartButton } from '@/features/cart/AddToCartButton';
import { useCartIds } from '@/features/cart/useCart';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { Button } from '@/ui/components/button';

const purchase = t.lanes.commerce.purchase;
const units = courseDetailLaneText.units;

export function LessonCartBuy({
  productId,
  title,
  priceMxn,
  unitProductId = null,
  courseProductId = null,
}: {
  productId: string;
  title: string;
  /** Precio vigente leído de product_prices */
  priceMxn: number;
  /** El producto de la unidad de la clase, si la unidad se vende. Con él en el carrito la clase ya va incluida */
  unitProductId?: string | null;
  /** El producto del curso completo, si se vende. Con él en el carrito la clase ya va incluida */
  courseProductId?: string | null;
}) {
  const cart = useCartIds();
  const listed = (id: string | null): boolean => id !== null && cart.includes(id.toLowerCase());
  // El curso va primero, como en lessonState. Si están los dos, lo que la incluye todo es el curso
  const coveredBy = listed(courseProductId) ? 'course' : listed(unitProductId) ? 'unit' : null;
  return (
    <section
      aria-label={purchase.regionLabel}
      data-lesson-cart-buy=""
      className="flex flex-col gap-3 rounded-lg border border-line p-4"
    >
      <h2 className="text-lg font-bold text-fg">{title}</h2>
      <p className="text-sm text-fg-muted">
        {purchase.intro}
        {coveredBy ? null : ` ${contentLaneText.lesson.cartIntro}`}
      </p>
      <p className="m-0 flex flex-col text-sm">
        <span className="text-xs font-semibold text-fg-muted">{purchase.priceLabel}</span>
        <span className="font-semibold">{t.billing.price(priceMxn)}</span>
      </p>
      {coveredBy ? (
        <div className="flex flex-col gap-2">
          <Button asChild variant="primary">
            <Link to={t.lanes.cart.paths.cart}>
              <ShoppingCart aria-hidden />
              {t.lanes.cart.add.inCart}
            </Link>
          </Button>
          <p
            data-covered-by={coveredBy}
            className="m-0 inline-flex items-center gap-1 text-sm font-semibold text-heading"
          >
            {coveredBy === 'course' ? units.inCourse : units.inUnit}
            <Check aria-hidden className="size-4" />
          </p>
        </div>
      ) : (
        <AddToCartButton productId={productId} title={title} variant="primary" />
      )}
    </section>
  );
}
