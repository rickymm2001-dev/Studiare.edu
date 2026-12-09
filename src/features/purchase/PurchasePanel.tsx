// Panel para comprar un curso con un solo pago (B1). Reutilizable: lo recibe cualquier página que venda una clase,
// un bloque o una materia. No sabe de precios, los recibe ya leídos de product_prices. El servidor decide el cobro
import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  startCourseCheckout,
  type CourseCheckoutResult,
  type CourseMethod,
} from '@/data/commerce/courseCheckout';
import { getCloud } from '@/data/cloud/client';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import { RadioCards } from '@/ui/components/radio-cards';

const text = t.lanes.commerce.purchase;

export type StartCheckout = (
  productId: string,
  method: CourseMethod,
) => Promise<CourseCheckoutResult>;

/** Por omisión llama a la función del servidor con la nube de la sesión */
const startWithCloud: StartCheckout = async (productId, method) => {
  const cloud = getCloud();
  if (!cloud) return { ok: false, reason: 'not_configured' };
  return startCourseCheckout(cloud, productId, method);
};

export interface PurchasePanelProps {
  productId: string;
  title: string;
  /** Precio vigente leído de product_prices, o null si no tiene */
  priceMxn: number | null;
  /** Abre la página de pago. Se inyecta en pruebas y en la demostración */
  start?: StartCheckout;
  /** Cómo se sale a la página de pago. Por omisión cambia la dirección del navegador */
  redirect?: (url: string) => void;
  demo?: boolean;
}

export function PurchasePanel({
  productId,
  title,
  priceMxn,
  start = startWithCloud,
  redirect = (url) => {
    window.location.assign(url);
  },
  demo = false,
}: PurchasePanelProps) {
  const navigate = useNavigate();
  const [method, setMethod] = useState<CourseMethod>('card');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const result = await start(productId, method);
    if (!result.ok) {
      setFailure(text.failures[result.reason]);
      setBusy(false);
      return;
    }
    if (result.kind === 'open') {
      redirect(result.url);
      return;
    }
    // Ya había un pago en espera. Se sigue en la pantalla de resultado
    void navigate(`${t.lanes.commerce.paths.purchaseResult}?orden=${result.orderId}`);
  };

  return (
    <section
      aria-label={text.regionLabel}
      className="flex flex-col gap-3 rounded-lg border border-line p-4"
    >
      {demo ? (
        <p className="text-sm font-semibold text-fg-muted">{t.lanes.commerce.purchase.demoLabel}</p>
      ) : null}
      <h2 className="text-lg font-bold text-fg">{title}</h2>
      <p className="text-sm text-fg-muted">{text.intro}</p>
      <p className="text-sm">
        <span className="text-fg-muted">{text.priceLabel}. </span>
        <span className="font-semibold">
          {priceMxn === null ? text.priceMissing : t.billing.price(priceMxn)}
        </span>
      </p>
      <RadioCards<CourseMethod>
        legend={text.methodsLabel}
        value={method}
        onValueChange={setMethod}
        options={(['card', 'oxxo', 'spei'] as const).map((value) => ({
          value,
          label: text.methods[value].label,
          description: text.methods[value].hint,
        }))}
      />
      <p role="alert" aria-live="assertive" className="min-h-5 text-sm text-danger">
        {failure}
      </p>
      <Button type="button" onClick={() => void submit()} disabled={busy || priceMxn === null}>
        {busy ? text.submitting : text.submit}
      </Button>
    </section>
  );
}
