// El lugar del contador del carrito en la barra. El contador y el almacén del carrito se cargan aparte, y solo con
// la bandera courseCart encendida, para que no pesen en el JavaScript inicial (presupuesto de 300 KB)
import { lazy, Suspense } from 'react';
import { isFeatureEnabled } from '@/config/featureFlags';

const CartBadge = lazy(() => import('./CartBadge').then((m) => ({ default: m.CartBadge })));

export function CartBadgeSlot() {
  if (!isFeatureEnabled('courseCart')) return null;
  return (
    <Suspense fallback={null}>
      <CartBadge />
    </Suspense>
  );
}
