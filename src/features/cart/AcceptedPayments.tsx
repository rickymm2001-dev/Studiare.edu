// Puedes pagar con, y las marcas de lo que hoy se acepta. Cada una sale solo con su bandera, la de Mercado Pago y la de
// Apple Pay y Google Pay. Con todo apagado no sale el renglón
import { useId } from 'react';
import { cartLaneText } from '@/i18n/lanes/cart';
import { cn } from '@/ui/cn';
import { ApplePayMark, GooglePayMark, MercadoPagoMark } from '@/ui/components/payment-marks';

export function AcceptedPayments({
  mercadoPago,
  wallets,
  className,
}: {
  mercadoPago: boolean;
  wallets: boolean;
  className?: string;
}) {
  const id = useId();
  if (!mercadoPago && !wallets) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2', className)}>
      <p id={id} className="m-0 text-sm text-fg-muted">
        {cartLaneText.pay.acceptedLabel}
      </p>
      <ul aria-labelledby={id} className="m-0 flex list-none items-center gap-4 p-0">
        {mercadoPago ? (
          <li className="flex">
            <MercadoPagoMark className="h-6" />
          </li>
        ) : null}
        {wallets ? (
          <>
            <li className="flex">
              <ApplePayMark />
            </li>
            <li className="flex">
              <GooglePayMark />
            </li>
          </>
        ) : null}
      </ul>
    </div>
  );
}
