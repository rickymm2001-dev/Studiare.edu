// Panel para comprar un curso con un solo pago (B1). Reutilizable: lo recibe cualquier página que venda una clase,
// un bloque o una materia. No sabe de precios, los recibe ya leídos de product_prices. El servidor decide el cobro.
// Con la bandera courseMercadoPago la única forma de pago es Mercado Pago, y la compra va por create-cart-checkout como
// un carrito de ese solo curso, sin cupón y con el precio que el panel ya muestra como total esperado.
//
// Abrir el panel no crea ninguna compra. La compra nace cuando el alumno pulsa Ir a pagar o cuando elige a propósito
// Apple Pay o Google Pay, que es cuando se piden los botones directos de la billetera (CourseWalletPay). Con la bandera
// courseStripeHosted, que nace apagada, y Mercado Pago no hay botones directos. Ir a pagar lleva a la página de pago de
// Stripe, que muestra la billetera del aparato
import { lazy, Suspense, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { isFeatureEnabled } from '@/config/featureFlags';
import { readWalletSetup } from '@/features/billing/wallet/walletSetup';
import type { CartCheckoutFailureReason, WaitingVoucher } from '@/data/commerce/cartCheckout';
import type {
  CartMethod,
  CourseCheckoutResult,
  CourseMethod,
} from '@/data/commerce/courseCheckout';
import {
  startWithCloud as startCartWithCloud,
  type StartCartFn,
} from '@/features/cart/cartLoaders';
import { PaymentTiles, type WalletBrand } from '@/features/cart/PaymentTiles';
import { WaitingVoucherNotice } from '@/features/cart/WaitingVoucherNotice';
import { startWithCloud } from './cloudLoaders';
import { usePageRestored } from '@/features/shared/usePageRestored';
import { MyCoursesLink } from '@/features/store/parts';
import { t } from '@/i18n/es-MX';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { Button } from '@/ui/components/button';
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
  /** Si la bandera courseStripeHosted está prendida. La demostración la enseña siempre. Se inyecta en pruebas */
  stripeHosted?: boolean;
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
    case 'rate_limited':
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
  wallets: walletsOn = isFeatureEnabled('courseWallets'),
  walletKey = walletsOn ? (readWalletSetup(true)?.publishableKey ?? null) : null,
  redirect = (url) => {
    window.location.assign(url);
  },
  demo = false,
  stripeHosted = demo || isFeatureEnabled('courseStripeHosted'),
}: PurchasePanelProps) {
  const navigate = useNavigate();
  const [method, setMethod] = useState<CourseMethod>('card');
  // El alumno eligió a propósito Apple Pay y Google Pay, o pulsó Mostrar Apple Pay y Google Pay
  // cuando la tarjeta ya venía elegida. Solo entonces se montan los botones directos, porque Stripe no los pinta sin
  // una sesión de pago y pedirla crea una compra pendiente
  const [viaWallet, setViaWallet] = useState(false);
  // Cuál de los dos botones se ve elegido. Para el servidor los dos son card
  const [brand, setBrand] = useState<WalletBrand>('applePay');
  // Con la llave, Apple Pay y Google Pay cobran con sus botones directos, sin salir de la página. Con Mercado Pago y la
  // página de Stripe prendida no se montan, porque Ir a pagar lleva a esa página. Sin la página de Stripe solo existen
  // como botones, así que sin la llave no se ofrecen
  const directKey = walletsOn && !(mercadoPago && stripeHosted) ? walletKey : null;
  const wallets = walletsOn && (stripeHosted || directKey !== null);
  const canCharge = mercadoPago || stripeHosted || wallets;
  // Con Apple Pay y Google Pay se paga con sus botones. Ir a pagar solo sale si además existe la página de Stripe
  const byButtons = !stripeHosted && (mercadoPago ? wallets && viaWallet : true);
  const walletShown = directKey !== null && viaWallet && priceMxn !== null && !demo;
  // Los botones ya se montaron alguna vez aquí, así que puede haber una compra abierta por create-cart-checkout. Desde
  // entonces Ir a pagar va por ese mismo camino, que sí cambia la sesión. Por create-course-checkout chocaría con ella
  // y contestaría pending_overlap hasta que venza
  const [walletOpened, setWalletOpened] = useState(false);
  if (walletShown && !walletOpened) setWalletOpened(true);
  const [busy, setBusy] = useState(false);
  // Al volver de la página de pago con atrás, el botón deja de decir «Procesando…»
  usePageRestored(() => {
    setBusy(false);
  });
  const [failure, setFailure] = useState<string | null>(null);
  // La ficha sin pagar de otra compra que estorba a esta, y la que el alumno ya dijo que no va a pagar
  const [waiting, setWaiting] = useState<WaitingVoucher | null>(null);
  const [discardId, setDiscardId] = useState<string | null>(null);
  const walletsHint =
    directKey !== null ? text.methods.wallets.hintDirect : text.methods.wallets.hint;
  const tileMethod = wallets && (viaWallet || !mercadoPago) ? 'card' : 'mercadopago';

  // Sin Mercado Pago, los botones de la billetera piden su compra por el carrito. Si contesta pending_overlap, lo más
  // común es que el alumno ya había abierto su pago con Ir a pagar (por create-course-checkout) y regresó con atrás.
  // La billetera no abrió nada, así que se quita y Ir a pagar vuelve a create-course-checkout, que retoma esa orden
  const walletFailure = (reason: CartCheckoutFailureReason) => {
    if (reason === 'pending_overlap' && !mercadoPago && stripeHosted) {
      setViaWallet(false);
      setWalletOpened(false);
      setFailure(text.failures.pending_overlap_resume);
      return;
    }
    setFailure(cartFailureText(reason));
  };

  // Un pago en camino se sigue en la pantalla de resultado. Una ficha sin pagar se puede seguir o cancelar aquí
  const showPending = (checkoutId: string, voucher: boolean) => {
    if (voucher) {
      setFailure(null);
      setWaiting({ kind: 'checkout', id: checkoutId });
      return;
    }
    void navigate(`${t.lanes.commerce.paths.purchaseResult}?carrito=${checkoutId}`);
  };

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
  const submitCart = async (amountMxn: number, cartMethod: CartMethod, discard?: string) => {
    const result = await startCart({
      productIds: [productId],
      method: cartMethod,
      couponCode: null,
      expectedTotalCents: Math.round(amountMxn * 100),
      ...(discard ? { discardCheckoutId: discard } : {}),
    });
    if (!result.ok) {
      if (result.waiting) setWaiting(result.waiting);
      else setFailure(cartFailureText(result.reason));
      setBusy(false);
      return;
    }
    if (result.kind === 'open') {
      redirect(result.url);
      return;
    }
    const voucher = result.kind === 'pending_payment' && result.voucher === true;
    if (voucher) setBusy(false);
    showPending(result.checkoutId, voucher);
  };

  const submit = async (discard?: string) => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    setWaiting(null);
    if (mercadoPago) {
      if (priceMxn === null) {
        setBusy(false);
        return;
      }
      await submitCart(priceMxn, wallets && viaWallet ? 'card' : 'mercadopago', discard);
      return;
    }
    if (walletOpened && priceMxn !== null) {
      await submitCart(priceMxn, method, discard);
      return;
    }
    await submitStripe();
  };

  const discardWaiting = (voucher: WaitingVoucher) => {
    if (walletShown) {
      // Los botones piden otra vez su sesión, ahora con la ficha descartada
      setWaiting(null);
      setDiscardId(voucher.id);
      return;
    }
    void submit(voucher.id);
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
      {!canCharge ? (
        <p role="status" className="m-0 text-sm text-fg-muted">
          {text.failures.not_configured}
        </p>
      ) : mercadoPago || !stripeHosted ? (
        // En Mercado Pago el alumno escoge tarjeta, OXXO, SPEI o saldo. Con courseWallets se suman Apple Pay y Google Pay
        <PaymentTiles
          legend={text.methodsLabel}
          method={tileMethod}
          brand={brand}
          onChange={(value, nextBrand) => {
            if (nextBrand) setBrand(nextBrand);
            setViaWallet(value === 'card');
            // De Apple Pay a Google Pay no cambia nada de lo que se cobra ni la sesión ya pedida
            if (value === tileMethod) return;
            setFailure(null);
            setWaiting(null);
            // El sí a cancelar vale para ese intento. Al volver a los botones no debe viajar sin otro clic
            setDiscardId(null);
          }}
          mercadoPago={mercadoPago}
          wallets={wallets}
        />
      ) : (
        <RadioCards<CourseMethod>
          legend={text.methodsLabel}
          value={method}
          onValueChange={(value) => {
            setMethod(value);
            setDiscardId(null);
            setViaWallet(value === 'card');
          }}
          options={(['card', 'oxxo', 'spei'] as const).map((value) => {
            const viaWallets = wallets && value === 'card';
            const shown = viaWallets ? text.methods.wallets : text.methods[value];
            return {
              value,
              label: shown.label,
              description: viaWallets ? walletsHint : shown.hint,
            };
          })}
        />
      )}
      {/* Sin Mercado Pago la tarjeta ya viene elegida y elegirla otra vez no avisa. Este botón pide los botones */}
      {directKey !== null &&
      !mercadoPago &&
      method === 'card' &&
      !viaWallet &&
      priceMxn !== null &&
      !demo ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="self-start max-lg:min-h-touch"
          onClick={() => {
            setViaWallet(true);
          }}
        >
          {text.showWallets}
        </Button>
      ) : null}
      {directKey !== null && viaWallet && priceMxn !== null && !demo ? (
        <Suspense fallback={null}>
          <CourseWalletPay
            publishableKey={directKey}
            request={{
              productIds: [productId],
              couponCode: null,
              expectedTotalCents: Math.round(priceMxn * 100),
              ...(discardId ? { discardCheckoutId: discardId } : {}),
            }}
            hosted={stripeHosted}
            start={startCart}
            onPaid={(checkoutId) => {
              void navigate(`${t.lanes.commerce.paths.purchaseResult}?carrito=${checkoutId}`);
            }}
            onPending={showPending}
            onFailure={(result) => {
              if (result.waiting) {
                setFailure(null);
                setWaiting(result.waiting);
                return;
              }
              walletFailure(result.reason);
            }}
          />
        </Suspense>
      ) : null}
      <p role="alert" aria-live="assertive" className="min-h-5 text-sm text-danger">
        {failure}
        {/* El pago en espera que estorba se ve y se sigue en Mis compras */}
        {failure === text.failures.pending_overlap ? (
          <>
            {' '}
            <Link
              to={shellNavText.paths.purchases}
              className="font-semibold underline underline-offset-4"
            >
              {text.seeMyPurchases}
            </Link>
          </>
        ) : null}
        {/* Lo que ya tiene se abre en Mis cursos */}
        {failure === text.failures.already_owned ? (
          <>
            {' '}
            <MyCoursesLink className="text-inherit" />
          </>
        ) : null}
      </p>
      {waiting ? (
        <WaitingVoucherNotice
          voucher={waiting}
          busy={busy}
          onDiscard={() => {
            discardWaiting(waiting);
          }}
        />
      ) : null}
      {byButtons ? null : (
        <Button type="button" onClick={() => void submit()} disabled={busy || priceMxn === null}>
          {busy ? text.submitting : text.submit}
        </Button>
      )}
      <p className="m-0 text-xs text-fg-muted">
        {text.refundNote}{' '}
        <Link to={LEGAL_REFUNDS_PATH} className="underline underline-offset-2">
          {text.refundLink}
        </Link>
      </p>
    </section>
  );
}
