// Compras, una pestaña de Ventas de Administración. El buscador con el detalle de cada compra y, plegado al final, lo que
// alguna vez no cuadró en las pasarelas. Lo que pide una decisión va en Por resolver (sales/PendingBoard.tsx). Los cobros de
// planes y pases (RecentPaymentsCard) son de la edición del ENARM y no van aquí
import type { RefundOrder } from './OrderDetail';
import { OrdersSection, PaymentLog } from './OrdersSection';

export function SalesPanel({
  orderId,
  orderKey,
  refundOrder,
}: {
  /** La compra a la que lleva un aviso o un cobro por revisar */
  orderId?: string | undefined;
  /** Cambia con cada enlace a una compra, para abrirla aunque ya haya otra */
  orderKey: string;
  refundOrder?: RefundOrder;
}) {
  return (
    <div className="flex flex-col gap-5">
      <OrdersSection key={orderKey} orderId={orderId} refundOrder={refundOrder} />
      <PaymentLog />
    </div>
  );
}
