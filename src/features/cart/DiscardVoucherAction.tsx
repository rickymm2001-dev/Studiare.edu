// Cancelar una ficha sin pagar desde la espera del pago y desde Mis compras, sin tener que buscar otra vez los cursos.
// Los regresa al carrito y lleva ahí, donde sale el mismo aviso que ya existe (WaitingVoucherNotice). Aquí no se cancela
// nada. Si este dispositivo no ha visto que el servidor sabe cancelar, no sale (voucherDiscard)
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { addToCart, isInCart } from '@/data/commerce/cartStore';
import { discardState, serverDiscardsVouchers } from '@/data/commerce/voucherDiscard';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';

const text = t.lanes.commerce.purchase.waitingVoucher;

export function DiscardVoucherAction({
  checkoutId,
  productIds,
  className,
}: {
  checkoutId: string;
  productIds: readonly string[];
  className?: string;
}) {
  const navigate = useNavigate();
  const [offered] = useState(serverDiscardsVouchers);
  if (!offered || productIds.length === 0) return null;
  return (
    <div className={cn('flex flex-col items-start gap-2', className)}>
      <p className="m-0 text-sm text-fg-muted">{text.paidAlready}</p>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="max-lg:min-h-touch"
        onClick={() => {
          for (const productId of productIds) addToCart(productId);
          // Con el carrito lleno puede no caber alguno. Sin todos no se ofrece cancelar, solo se ve el carrito
          const all = productIds.every(isInCart);
          void navigate(t.lanes.cart.paths.cart, all ? { state: discardState(checkoutId) } : {});
        }}
      >
        {text.discard}
      </Button>
    </div>
  );
}
