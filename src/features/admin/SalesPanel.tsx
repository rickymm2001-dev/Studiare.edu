// Ventas, un panel de Administración. Primero lo que falta por resolver (devoluciones, transferencias y cobros que no
// cuadran), después las compras y las facturas, y al final, plegado, lo que se usa poco. Los cobros que entraron
// (RecentPaymentsCard, que se había quedado en una pantalla del ENARM sin ruta) se leen hasta que se abren
import { panelsLaneText } from '@/i18n/lanes/panels';
import { Disclosure } from '@/ui/components/disclosure';
import { InvoiceRequestsCard } from './InvoiceRequestsCard';
import { OrdersSection, PaymentLog } from './OrdersSection';
import { usePanelTarget } from './panelTarget';
import { RecentPaymentsCard } from './RecentPaymentsCard';
import { RefundsSection } from './RefundsSection';
import { useRecount } from '@/features/shared/panels/panelStatus';

const extras = panelsLaneText.courseAdmin.salesExtras;

export function SalesPanel() {
  const recount = useRecount();
  const { target, key } = usePanelTarget();
  const orderId = target?.orderId;
  return (
    <RefundsSection onChanged={recount}>
      <OrdersSection key={orderId === undefined ? 'todas' : key} orderId={orderId} />
      <InvoiceRequestsCard onChanged={recount} />
      <PaymentLog />
      <Disclosure title={extras.paymentsTitle} summary={extras.paymentsSummary} lazy>
        <RecentPaymentsCard />
      </Disclosure>
    </RefundsSection>
  );
}
