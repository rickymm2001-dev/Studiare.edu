// Pantalla de demostración de la compra (B1). Usa datos de demostración, con su etiqueta visible, y no llama a
// ninguna función ni a Stripe. No se publica en producción (src/app/routes/commerce.ts)
import { useMemo, useRef } from 'react';
import type { OrderStatusResult } from '@/data/commerce/courseCheckout';
import { t } from '@/i18n/es-MX';
import { PurchasePanel } from './PurchasePanel';
import { PurchaseResultView } from './PurchaseResultScreen';

const DEMO_ORDER = '00000000-0000-4000-8000-000000000001';
const text = t.lanes.commerce.demo;

export function PurchaseDemoScreen() {
  // Pendiente las primeras veces y pagada después, para ver la pantalla cambiar sola
  const calls = useRef(0);
  const load = useMemo(
    () => (): Promise<OrderStatusResult> => {
      calls.current += 1;
      const paid = calls.current > 2;
      return Promise.resolve({
        ok: true,
        order: {
          id: DEMO_ORDER,
          status: paid ? 'paid' : 'pending',
          method: 'spei',
          title: text.courseTitle,
          chargedMxn: 0,
          paidAt: paid ? new Date().toISOString() : null,
          expiresAt: null,
          hasAccess: paid,
        },
      });
    },
    [],
  );
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 p-4">
      <h1 className="text-xl font-bold text-fg">{text.title}</h1>
      <PurchasePanel
        demo
        productId="demostracion"
        title={text.courseTitle}
        priceMxn={null}
        start={() => Promise.resolve({ ok: false, reason: 'not_configured' })}
      />
      <PurchaseResultView demo orderId={DEMO_ORDER} load={load} intervalMs={2000} />
    </main>
  );
}
