// El contador del carrito en la barra superior. Un enlace con el número de productos (cursos, unidades o clases)
// juntados en este dispositivo, visible también en el teléfono. No se pinta con el carrito vacío ni con la bandera
// courseCart apagada. Va en el JavaScript inicial, así que solo importa el almacén local del carrito (sin zod ni la
// nube) y el texto de shellNav, nunca es-MX.ts
import { ShoppingCart } from 'lucide-react';
import { Link } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { useCartIds } from '@/features/cart/useCart';
import { shellNavText } from '@/i18n/lanes/shellNav';

export function CartBadge() {
  const count = useCartIds().length;
  if (count === 0 || !isFeatureEnabled('courseCart')) return null;
  return (
    <Link
      to={shellNavText.paths.cart}
      aria-label={shellNavText.cart.label(count)}
      data-cart-badge
      className="inline-flex min-h-touch min-w-touch items-center justify-center gap-1.5 rounded-full px-2.5 text-sm font-semibold text-topbar-fg hover:bg-muted"
    >
      <ShoppingCart aria-hidden className="size-5" />
      <span aria-hidden className="tabular-nums">
        {count}
      </span>
    </Link>
  );
}
