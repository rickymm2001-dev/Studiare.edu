// Ventas, un panel de Administración. Primero lo que falta por resolver (devoluciones, transferencias y cobros que no
// cuadran) y después las compras, las facturas, los avisos de las pasarelas y las regalías del mes. Los cobros que entraron
// (RecentPaymentsCard) no van aquí. Esa tarjeta lee los pagos de planes y pases de la edición del ENARM y deja marcar
// uno como devuelto a mano, y en pregrado una compra se busca en Compras y se devuelve por las devoluciones de arriba
import { InvoiceRequestsCard } from './InvoiceRequestsCard';
import { OrdersSection, PaymentLog } from './OrdersSection';
import { usePanelTarget } from './panelTarget';
import { RefundsSection } from './RefundsSection';
import { RoyaltyReportCard } from './royalty/RoyaltyReportCard';
import { useRecount } from '@/features/shared/panels/panelStatus';

export function SalesPanel() {
  const recount = useRecount();
  const { target, key } = usePanelTarget();
  const orderId = target?.orderId;
  return (
    <RefundsSection onChanged={recount}>
      <OrdersSection key={orderId === undefined ? 'todas' : key} orderId={orderId} />
      <InvoiceRequestsCard onChanged={recount} />
      <PaymentLog />
      <RoyaltyReportCard />
    </RefundsSection>
  );
}
