// Panel para comprar un curso con un solo pago (B1). Reutilizable: lo recibe cualquier página que venda una clase,
// un bloque o una materia. No sabe de precios, los recibe ya leídos de product_prices. El servidor decide el cobro.
// Con la bandera courseMercadoPago la única forma de pago es Mercado Pago, y la compra va por create-cart-checkout como
// un carrito de ese solo curso, sin cupón y con el precio que el panel ya muestra como total esperado
import { lazy, Suspense, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { isFeatureEnabled } from '@/config/featureFlags';
import { readWalletSetup } from '@/features/billing/wallet/walletSetup';
import type { CartCheckoutFailureReason } from '@/data/commerce/cartCheckout';
import type { CourseCheckoutResult, CourseMethod } from '@/data/commerce/courseCheckout';
import {
  startWithCloud as startCartWithCloud,
  type StartCartFn,
} from '@/features/cart/cartLoaders';
import { startWithCloud } from './cloudLoaders';
import { usePageRestored } from '@/features/shared/usePageRestored';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import { MercadoPagoMark, WalletMarks } from '@/ui/components/payment-marks';
import { RadioCards } from '@/ui/components/radio-cards';

const text = t.lanes.commerce.purchase;

export type StartCheckout = (
  productId: string,
  method: CourseMethod,
) => Promise<CourseCheckoutResult>;

export interface PurchasePanelProps {
  productId: string;
  title: string;
  /** Precio vigente leído de product_prices, o null si no tiene */
  priceMxn: number | null;
  /** Abre la página de pago. Se inyecta en pruebas y en la demostración */
  start?: StartCheckout;
  /** Abre la página de Mercado Pago por create-cart-checkout. Se inyecta en pruebas */
  startCart?: StartCartFn;
  /** Si la bandera courseMercadoPago está prendida. Se inyecta en pruebas */
  mercadoPago?: boolean;
  /** Si la bandera courseWallets está prendida. Se inyecta en pruebas */
  wallets?: boolean;
  /** La llave publicable de Stripe para los botones directos. null sin llave. Se inyecta en pruebas */
  walletKey?: string | null;
  /** Cómo se sale a la página de pago. Por omisión cambia la dirección del navegador */
  redirect?: (url: string) => void;
  demo?: boolean;
}

/** El texto de un fallo del cobro con Mercado Pago. Los que solo pasan con varios cursos o con cupón caen al genérico */
function cartFailureText(reason: CartCheckoutFailureReason): string {
  switch (reason) {
    case 'invalid':
    case 'unauthorized':
    case 'unavailable':
    case 'no_price':
    case 'already_owned':
    case 'pending_overlap':
    case 'not_configured':
    case 'unsafe_url':
    case 'price_changed':
    case 'min_charge':
    case 'failed':
      return text.failures[reason];
    default:
      return text.failures.failed;
  }
}

// Los botones de Apple Pay y Google Pay se cargan aparte, con Stripe.js, solo con la bandera y la llave publicable
const CourseWalletPay = lazy(() => import('@/features/billing/wallet/CourseWalletPay'));

export function PurchasePanel({
  productId,
  title,
  priceMxn,
  start = startWithCloud,
  startCart = startCartWithCloud,
  mercadoPago = isFeatureEnabled('courseMercadoPago'),
  wallets = isFeatureEnabled('courseWallets'),
  walletKey = wallets ? (readWalletSetup(true)?.publishableKey ?? null) : null,
  redirect = (url) => {
    window.location.assign(url);
  },
  demo = false,
}: PurchasePanelProps) {
  const navigate = useNavigate();
  const [method, setMethod] = useState<CourseMethod>('card');
  // Con Mercado Pago y courseWallets, si el alumno eligió Apple Pay, Google Pay o tarjeta con Stripe
  const [viaWallet, setViaWallet] = useState(false);
  // Con la llave, Apple Pay y Google Pay son dos botones directos y ya no hace falta la opción que lleva a Stripe
  const directKey = wallets ? walletKey : null;
  // Si Stripe no muestra ningún botón en este aparato, vuelve la opción que lleva a su página de pago
  const [walletsMissing, setWalletsMissing] = useState(false);
  const walletOption = wallets && (directKey === null || walletsMissing);
  const [busy, setBusy] = useState(false);
  // Al volver de la página de pago con atrás, el botón deja de decir «Procesando…»
  usePageRestored(() => {
    setBusy(false);
  });
  const [failure, setFailure] = useState<string | null>(null);

  const submitStripe = async () => {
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

  // Un carrito de este solo curso. El total esperado es el precio que el panel muestra, leído de la base. Si la base
  // calcula otro no abre nada y contesta price_changed
  // Con courseWallets la tarjeta de Stripe va por el mismo carrito, para que la base cuide los pagos en espera de las dos
  const submitCart = async (amountMxn: number, cartMethod: 'mercadopago' | 'card') => {
    const result = await startCart({
      productIds: [productId],
      method: cartMethod,
      couponCode: null,
      expectedTotalCents: Math.round(amountMxn * 100),
    });
    if (!result.ok) {
      setFailure(cartFailureText(result.reason));
      setBusy(false);
      return;
    }
    if (result.kind === 'open') {
      redirect(result.url);
      return;
    }
    void navigate(`${t.lanes.commerce.paths.purchaseResult}?carrito=${result.checkoutId}`);
  };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    if (mercadoPago) {
      if (priceMxn === null) {
        setBusy(false);
        return;
      }
      await submitCart(priceMxn, walletOption && viaWallet ? 'card' : 'mercadopago');
      return;
    }
    await submitStripe();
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
      <p className="m-0 flex flex-col text-sm">
        <span className="text-xs font-semibold text-fg-muted">{text.priceLabel}</span>
        <span className="font-semibold">
          {priceMxn === null ? text.priceMissing : t.billing.price(priceMxn)}
        </span>
      </p>
      {directKey && priceMxn !== null && !demo ? (
        <Suspense fallback={null}>
          <CourseWalletPay
            publishableKey={directKey}
            request={{
              productIds: [productId],
              couponCode: null,
              expectedTotalCents: Math.round(priceMxn * 100),
            }}
            start={startCart}
            onPaid={(checkoutId) => {
              void navigate(`${t.lanes.commerce.paths.purchaseResult}?carrito=${checkoutId}`);
            }}
            onPending={(checkoutId) => {
              void navigate(`${t.lanes.commerce.paths.purchaseResult}?carrito=${checkoutId}`);
            }}
            onFailure={(result) => {
              setFailure(cartFailureText(result.reason));
            }}
            onMissing={() => {
              setWalletsMissing(true);
            }}
          />
        </Suspense>
      ) : null}
      {mercadoPago ? (
        // Con Mercado Pago ahí el alumno escoge tarjeta, OXXO, SPEI o saldo. Con courseWallets se suma Apple Pay, Google
        // Pay o tarjeta con Stripe
        <RadioCards<'mercadopago' | 'card'>
          legend={text.methodsLabel}
          value={walletOption && viaWallet ? 'card' : 'mercadopago'}
          onValueChange={(value) => {
            setViaWallet(value === 'card');
          }}
          options={[
            {
              value: 'mercadopago',
              label: text.methods.mercadopago.label,
              description: text.methods.mercadopago.hint,
              icon: <MercadoPagoMark className="h-6" />,
            },
            ...(walletOption
              ? [
                  {
                    value: 'card' as const,
                    label: text.methods.wallets.label,
                    description: text.methods.wallets.hint,
                    icon: <WalletMarks />,
                  },
                ]
              : []),
          ]}
        />
      ) : (
        <RadioCards<CourseMethod>
          legend={text.methodsLabel}
          value={method}
          onValueChange={setMethod}
          options={(['card', 'oxxo', 'spei'] as const).map((value) => {
            const shown =
              walletOption && value === 'card' ? text.methods.wallets : text.methods[value];
            return { value, label: shown.label, description: shown.hint };
          })}
        />
      )}
      <p role="alert" aria-live="assertive" className="min-h-5 text-sm text-danger">
        {failure}
      </p>
      <Button type="button" onClick={() => void submit()} disabled={busy || priceMxn === null}>
        {busy ? text.submitting : text.submit}
      </Button>
      <p className="m-0 text-xs text-fg-muted">
        {text.refundNote}{' '}
        <Link to={LEGAL_REFUNDS_PATH} className="underline underline-offset-2">
          {text.refundLink}
        </Link>
      </p>
    </section>
  );
}
