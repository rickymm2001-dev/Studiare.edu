// El aviso de una ficha de OXXO o una transferencia que el alumno dejó sin pagar y que estorba a la compra de ahora. Una
// ficha pudo haberse pagado ya en la tienda y tardar en verse, así que nunca se cancela sola. El alumno decide si la
// sigue o si ya no la va a pagar, y solo entonces el servidor la cancela en la pasarela y abre la compra nueva
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import type { WaitingVoucher } from '@/data/commerce/cartCheckout';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';

const text = t.lanes.commerce.purchase.waitingVoucher;

export function WaitingVoucherNotice({
  voucher,
  busy,
  failed = false,
  onDiscard,
}: {
  voucher: WaitingVoucher;
  busy: boolean;
  /** Ya se pidió cancelarla y no se pudo confirmar. Solo queda ver cómo va ese pago */
  failed?: boolean;
  onDiscard: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, [voucher.id]);
  const query = `${voucher.kind === 'order' ? 'orden' : 'carrito'}=${voucher.id}`;
  return (
    <div
      ref={box}
      role="group"
      aria-label={text.title}
      tabIndex={-1}
      className="flex flex-col gap-3 rounded-md bg-warning-soft p-4 text-sm text-warning outline-none"
    >
      <p className="m-0 font-semibold">{text.title}</p>
      {failed ? (
        <p className="m-0">{text.failed}</p>
      ) : (
        <>
          <p className="m-0">{text.body}</p>
          <p className="m-0">{text.paidAlready}</p>
          <p className="m-0">{text.coupon}</p>
        </>
      )}
      <Link
        to={`${t.lanes.commerce.paths.purchaseResult}?${query}`}
        className="inline-flex items-center self-start font-semibold underline underline-offset-4 max-lg:min-h-touch"
      >
        {text.follow}
      </Link>
      {failed ? null : (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="max-lg:min-h-touch"
          disabled={busy}
          onClick={onDiscard}
        >
          {text.discard}
        </Button>
      )}
    </div>
  );
}
