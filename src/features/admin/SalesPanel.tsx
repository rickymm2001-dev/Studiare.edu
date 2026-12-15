// Ventas, un panel de Administración. Primero lo que falta por resolver (devoluciones, transferencias y cobros que no
// cuadran), después las compras y las facturas, y al final, plegado, lo que se usa poco
import { InvoiceRequestsCard } from './InvoiceRequestsCard';
import { OrdersSection, PaymentLog } from './OrdersSection';
import { RefundsSection } from './RefundsSection';
import { useRecount } from './attention';

export function SalesPanel() {
  const recount = useRecount();
  return (
    <div className="flex flex-col gap-5">
      <RefundsSection onChanged={recount}>
        <OrdersSection />
        <InvoiceRequestsCard onChanged={recount} />
      </RefundsSection>
      <PaymentLog />
    </div>
  );
}
