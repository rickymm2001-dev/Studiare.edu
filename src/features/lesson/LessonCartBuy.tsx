// La compra de la clase sola desde la clase con candado, con el carrito prendido (bandera courseCart). La clase se
// agrega al carrito y se paga ahí, donde se aplican el cupón y los créditos del alumno. Antes se pagaba con
// PurchasePanel, que abre el cobro sin cupón y sin créditos, así que quien tenía créditos pagaba completo. Va en el
// mismo marco que PurchasePanel, con el título y el precio, y en lugar del selector de pago lleva Agregar al carrito.
// Ya agregada, el botón pasa a ser Ver carrito, con En tu carrito y Quitar debajo
import { AddToCartButton } from '@/features/cart/AddToCartButton';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';

const purchase = t.lanes.commerce.purchase;

export function LessonCartBuy({
  productId,
  title,
  priceMxn,
}: {
  productId: string;
  title: string;
  /** Precio vigente leído de product_prices */
  priceMxn: number;
}) {
  return (
    <section
      aria-label={purchase.regionLabel}
      data-lesson-cart-buy=""
      className="flex flex-col gap-3 rounded-lg border border-line p-4"
    >
      <h2 className="text-lg font-bold text-fg">{title}</h2>
      <p className="text-sm text-fg-muted">
        {purchase.intro} {contentLaneText.lesson.cartIntro}
      </p>
      <p className="m-0 flex flex-col text-sm">
        <span className="text-xs font-semibold text-fg-muted">{purchase.priceLabel}</span>
        <span className="font-semibold">{t.billing.price(priceMxn)}</span>
      </p>
      <AddToCartButton productId={productId} title={title} variant="primary" />
    </section>
  );
}
