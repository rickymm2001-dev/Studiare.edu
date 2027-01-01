// El carrito de cursos (/carrito). Lista lo que el alumno juntó en este dispositivo, deja aplicar un cupón y paga todo en
// una sola compra. Se ve sin sesión, con lo que el catálogo público dice de cada curso, y para ver el total y pagar pide
// entrar. Con sesión, el total, el descuento y la validez de cada curso salen siempre de la cotización del servidor
// (quote_course_cart). Aquí no se calcula ni se escribe ningún precio. Debajo del total se dice cuánto se ahorra y a qué
// equivale, que es informativo (savings.ts). Con la bandera courseCart apagada la ruta lleva al catálogo y todo sigue
// como antes, con la compra directa de un curso. Con la bandera courseMercadoPago la única forma de pago es Mercado
// Pago, y ahí el alumno elige tarjeta, OXXO, SPEI o saldo.
//
// Abrir el carrito no crea ninguna compra. La compra nace cuando el alumno pulsa Ir a pagar o cuando elige a propósito
// Apple Pay o Google Pay, que es cuando se piden los botones directos de la billetera (CourseWalletPay). Con la bandera
// courseStripeHosted, que nace apagada, no hay botones directos. Ir a pagar lleva a la página de pago de Stripe, que
// muestra la billetera del aparato. Sin Mercado Pago esa bandera ofrece además la lista de tarjeta, OXXO y SPEI
import {
  CalendarDays,
  ListChecks,
  MessageCircle,
  NotebookPen,
  Repeat,
  ShoppingCart,
  Smartphone,
  type LucideIcon,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { CartCheckoutResult, CartMethod, WaitingVoucher } from '@/data/commerce/cartCheckout';
import { readWalletSetup } from '@/features/billing/wallet/walletSetup';
import { CART_MAX_LINES, removeFromCart } from '@/data/commerce/cartStore';
import { readDiscardState } from '@/data/commerce/voucherDiscard';
import { useSignedOut } from '@/features/catalog/useSignedOut';
import { usePageRestored } from '@/features/shared/usePageRestored';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { CourseSupportApi } from '@/data/catalog/courseSupport';
import {
  indexProducts,
  sharedAccessMonths,
  type ProductIndex,
} from '@/features/catalog/next/CourseScreenModel';
import {
  defaultLoadAccess,
  defaultLoadCatalog,
  type LoadAccess,
  type LoadCatalog,
} from '@/features/store/loaders';
import { EmptyPurchase } from '@/features/purchase/EmptyPurchase';
import { InviteLine } from '@/features/purchase/InviteLine';
import { StoreBackLink, MyCoursesLink } from '@/features/store/parts';
import { useCartSupport } from '@/features/support/useCartSupport';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { Button } from '@/ui/components/button';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { AcceptedPayments } from './AcceptedPayments';
import { readCartCoupon, saveCartCoupon } from './cartCoupon';
import { quoteWithCloud, startWithCloud, type QuoteCartFn, type StartCartFn } from './cartLoaders';
import {
  CartLineItem,
  CouponBox,
  CreditsBox,
  MethodPicker,
  SummaryBlock,
  type LineView,
} from './CartParts';
import { CartPanel, CartRefundNote, CartSupportMessages } from './CartPanel';
import type { WalletBrand } from './PaymentTiles';
import { cartSavings, indexCatalog, type CatalogEntry } from './savings';
import { SavingsNote } from './SavingsNote';
import { useCartIds } from './useCart';
import { useCartQuote } from './useCartQuote';
import { WaitingVoucherNotice } from './WaitingVoucherNotice';

const text = t.lanes.cart;
const price = (mxn: number): string => t.billing.price(mxn);
const catalogPath = t.lanes.content.paths.store;
const resultPath = t.lanes.commerce.paths.purchaseResult;

// Los botones de Apple Pay y Google Pay se cargan aparte, con Stripe.js, solo con la bandera y la llave publicable
const CourseWalletPay = lazy(() => import('@/features/billing/wallet/CourseWalletPay'));
const NO_ACCESS: readonly AccessEntry[] = [];

export interface CartScreenProps {
  /** Si la bandera courseCart está prendida. Se inyecta en pruebas */
  enabled?: () => boolean;
  /** Si la bandera courseMercadoPago está prendida. Se inyecta en pruebas */
  mercadoPago?: () => boolean;
  /** Si la bandera courseWallets está prendida. Se inyecta en pruebas */
  wallets?: () => boolean;
  /** La llave publicable de Stripe para los botones directos. null sin llave. Se inyecta en pruebas */
  walletKey?: () => string | null;
  /** Si la bandera courseStripeHosted está prendida. Se inyecta en pruebas */
  stripeHosted?: () => boolean;
  quote?: QuoteCartFn;
  start?: StartCartFn;
  /** Cómo se sale a la página de pago. Por omisión cambia la dirección del navegador */
  redirect?: (url: string) => void;
  loadCatalog?: LoadCatalog;
  /** Fuerza la vista sin sesión o con sesión. Por omisión sale del estado de la nube */
  signedOut?: boolean;
  /** Lo que el alumno ya tiene, para el mensaje del seguimiento. Solo se pide con sesión */
  loadAccess?: LoadAccess;
  /** El seguimiento por WhatsApp y Meet. Por omisión lo manda la bandera courseSupport */
  supportEnabled?: boolean;
  supportApi?: Pick<CourseSupportApi, 'loadPublic'>;
}

/** La tarjeta de quien no ha entrado y la que aparta el lugar mientras se calcula el total */
const summaryCard = 'flex flex-col gap-4 rounded-lg border border-line bg-surface p-5';

/** Lo que trae cualquier compra, con el plazo si se conoce, y el seguimiento de lo que lleva si aplica */
function CartBenefits({
  accessMonths,
  perks,
}: {
  accessMonths: number | null;
  perks: readonly string[];
}) {
  // Los iconos de contentLaneText.store.includes, en su orden. Sin plazo no va el del calendario
  const icons: readonly LucideIcon[] = [
    Smartphone,
    ...(accessMonths === null ? [] : [CalendarDays]),
    NotebookPen,
    Repeat,
  ];
  const benefits = [
    ...contentLaneText.store.includes(accessMonths).map((label, index) => ({
      label,
      icon: icons[index] ?? ListChecks,
    })),
    ...perks.map((label) => ({ label, icon: MessageCircle })),
  ];
  return (
    <section
      aria-labelledby="carrito-incluye"
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5"
    >
      <h2 id="carrito-incluye" className="m-0 text-lg font-bold text-heading">
        {text.screen.includesTitle}
      </h2>
      <ul
        aria-label={courseDetailLaneText.cart.benefitsLabel}
        className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-x-4 gap-y-3 p-0"
      >
        {benefits.map(({ label, icon: Icon }) => (
          <li key={label} className="flex items-center gap-3 text-sm text-fg">
            <span
              aria-hidden
              className="grid size-9 shrink-0 place-items-center rounded-md bg-primary-soft text-primary-ink"
            >
              <Icon strokeWidth={1.75} className="size-4.5" />
            </span>
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CartScreen({
  enabled = () => isFeatureEnabled('courseCart'),
  ...rest
}: CartScreenProps) {
  if (!enabled()) return <Navigate to={catalogPath} replace />;
  return <CartBody {...rest} />;
}

function CartBody({
  mercadoPago = () => isFeatureEnabled('courseMercadoPago'),
  wallets = () => isFeatureEnabled('courseWallets'),
  walletKey = () => readWalletSetup(true)?.publishableKey ?? null,
  stripeHosted = () => isFeatureEnabled('courseStripeHosted'),
  quote = quoteWithCloud,
  start = startWithCloud,
  redirect = (url) => {
    window.location.assign(url);
  },
  loadCatalog = defaultLoadCatalog,
  signedOut,
  loadAccess = defaultLoadAccess,
  supportEnabled = isFeatureEnabled('courseSupport'),
  supportApi,
}: Omit<CartScreenProps, 'enabled'>) {
  const navigate = useNavigate();
  const location = useLocation();
  const ids = useCartIds();
  const cloudSignedOut = useSignedOut();
  const withMercadoPago = mercadoPago();
  const withHosted = stripeHosted();
  // Con la llave, Apple Pay y Google Pay cobran con sus botones directos, sin salir de la página. Con Mercado Pago y la
  // página de Stripe prendida no se montan. Ir a pagar lleva a esa página, que sirve aunque este navegador no los tenga
  const directKey = wallets() && !(withMercadoPago && withHosted) ? walletKey() : null;
  // Sin la página de Stripe las billeteras solo existen como botones, así que sin la llave no se ofrecen
  const withWallets = wallets() && (withHosted || directKey !== null);
  const canCharge = withMercadoPago || withHosted || withWallets;
  // El alumno eligió a propósito Apple Pay y Google Pay, o pulsó Mostrar Apple Pay y Google Pay cuando la
  // tarjeta ya venía elegida. Solo entonces se montan los botones directos, porque Stripe no los pinta sin una sesión de
  // pago y pedirla crea una compra pendiente
  const [walletAsked, setWalletAsked] = useState(false);
  // Cuál de los dos botones se ve elegido. Para el servidor los dos son card
  const [brand, setBrand] = useState<WalletBrand>('applePay');
  // Al volver de la página de pago sin pagar, el cupón aceptado sigue puesto
  const [requested, setRequested] = useState<string | null>(readCartCoupon);
  // null es que no ha dicho nada. Los créditos nunca se usan sin que el alumno lo pida
  const [useCredits, setUseCredits] = useState<boolean | null>(null);
  const [method, setMethod] = useState<CartMethod>(withMercadoPago ? 'mercadopago' : 'card');
  const [busy, setBusy] = useState(false);
  // Al volver de la página de pago con atrás, el botón deja de decir «Procesando…»
  usePageRestored(() => {
    setBusy(false);
  });
  const [failure, setFailureText] = useState<string | null>(null);
  // La ficha sin pagar de otra compra que estorba a esta, y la que el alumno ya dijo que no va a pagar.
  // La primera también llega con la navegación, desde la espera del pago o desde Mis compras (DiscardVoucherAction)
  // failed es que se pidió cancelarla y no se pudo confirmar
  const [waiting, setWaiting] = useState<(WaitingVoucher & { failed?: boolean }) | null>(() =>
    readDiscardState(location.state),
  );
  // Se lee una sola vez. Al recargar, o al volver de la página de pago, el aviso no sale por una ficha ya cancelada
  useEffect(() => {
    if (readDiscardState(location.state) === null) return;
    void navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, navigate]);
  const [discarded, setDiscarded] = useState<WaitingVoucher | null>(null);
  const setFailure = (next: string | null) => {
    setFailureText(next);
    setWaiting(null);
  };
  const [changed, setChanged] = useState(false);
  const [announce, setAnnounce] = useState('');
  const guestByCloud = signedOut ?? cloudSignedOut;
  const q = useCartQuote(quote, ids, requested, useCredits, !guestByCloud);
  const view = q.view;
  const guest = guestByCloud || view?.status === 'unauthorized';

  // Lo que el catálogo público dice de cada curso. Da los títulos y precios a quien no ha entrado, y a todos lo que
  // costaría comprar lo mismo por separado. Si no carga, el carrito sigue igual y solo falta el ahorro
  const [offers, setOffers] = useState<Map<string, CatalogEntry>>(new Map());
  // El mismo catálogo da la tabla de la caja Tu carrito, agrupada por curso y tipo como en la ficha (lámina 8)
  const [products, setProducts] = useState<ProductIndex>(new Map());
  const hasItems = ids.length > 0;
  useEffect(() => {
    if (!hasItems) return;
    let stopped = false;
    void loadCatalog().then((result) => {
      if (stopped || !result.ok) return;
      setOffers(indexCatalog(result.catalog));
      setProducts(indexProducts(result.catalog));
    });
    return () => {
      stopped = true;
    };
  }, [hasItems, loadCatalog]);
  // Lo que ya tiene cuenta para el porcentaje del seguimiento. Sin sesión no se pide
  const [access, setAccess] = useState<readonly AccessEntry[]>(NO_ACCESS);
  useEffect(() => {
    if (!hasItems || guestByCloud || !supportEnabled) return;
    let stopped = false;
    void loadAccess().then((result) => {
      if (!stopped && result.ok) setAccess(result.access);
    });
    return () => {
      stopped = true;
    };
  }, [hasItems, guestByCloud, supportEnabled, loadAccess]);
  const [now] = useState(() => new Date());
  // La caja Tu carrito solo trae lo que se cobra. Lo que el servidor señaló se queda en la lista, con su aviso, y no
  // entra en el total
  const flagged = view?.status === 'ready' ? view.flagged : null;
  const chargedIds = useMemo(
    () => (flagged ? ids.filter((id) => !flagged.some((item) => item.productId === id)) : ids),
    [ids, flagged],
  );
  // El plazo de lo que lleva sale del catálogo. Si algo da otro plazo, o el catálogo no cargó, no se dice ninguno
  const accessMonths = sharedAccessMonths(chargedIds.map((id) => products.get(id.toLowerCase())));
  const notes = useCartSupport({
    ids: chargedIds,
    index: products,
    access,
    now,
    enabled: supportEnabled,
    ...(supportApi ? { api: supportApi } : {}),
  });

  const ready = view?.status === 'ready' ? view : null;
  const quoted = ready?.quote ?? null;
  // Un cupón también puede dejar el total debajo del mínimo. Entonces no hay cotización, pero el cupón se puede quitar
  const short = ready?.blocking?.kind === 'min_charge' ? ready.blocking : null;
  const couponCode = quoted?.couponCode ?? short?.couponCode ?? null;
  // Se recuerda el cupón solo cuando el servidor lo aceptó, y se olvida cuando lo rechaza o el carrito queda vacío
  const couponRejected = ready !== null && ready.couponProblem !== null;
  const cartEmpty = ids.length === 0;
  useEffect(() => {
    if (cartEmpty || couponRejected) saveCartCoupon(null);
    else if (couponCode !== null) saveCartCoupon(couponCode);
  }, [cartEmpty, couponRejected, couponCode]);
  // El cupón y los créditos cubrieron todo. No hay nada que cobrar, así que no se elige forma de pago y no se abre ninguna
  // pasarela. El servidor vuelve a hacer la cuenta y da el acceso al confirmar
  const free = quoted?.amountCents === 0;
  // Lo que se anuncia. El aviso de cupón aplicado sale del estado, y el de quitar algo lo pone la acción
  const spoken = announce !== '' ? announce : couponCode ? text.coupon.applied(couponCode) : '';

  const lines: LineView[] = useMemo(
    () =>
      ids.map((productId) => {
        const flag = ready?.flagged.find((item) => item.productId === productId)?.reason ?? null;
        const line = quoted?.lines.find((item) => item.productId === productId) ?? null;
        const offer = offers.get(productId);
        const product = products.get(productId.toLowerCase());
        return {
          productId,
          title:
            line?.title ?? q.titles.get(productId) ?? offer?.title ?? text.screen.unknownProduct,
          quoted: line,
          flag,
          listMxn: guest ? (offer?.priceMxn ?? null) : null,
          about: product
            ? { kind: product.kind, course: product.subject.title, slug: product.subject.slug }
            : null,
        };
      }),
    // q.titles es una referencia estable que cambia por dentro. view cubre sus cambios
    // eslint-disable-next-line react-hooks/exhaustive-deps -- los títulos viven en un Map estable
    [ids, ready, quoted, offers, products, guest, view],
  );

  // Con sesión cuenta solo lo que entra en el total. Sin sesión, lo que el catálogo dice de cada curso
  const savings = useMemo(() => {
    if (quoted) return cartSavings(quoted.lines, offers, quoted.discountMxn);
    if (!guest) return null;
    const known = ids.flatMap((productId) => {
      const entry = offers.get(productId);
      return entry ? [{ productId, listMxn: entry.priceMxn }] : [];
    });
    return cartSavings(known, offers, 0);
  }, [quoted, guest, ids, offers]);

  const oxxoMax = quoted?.oxxoMaxMxn ?? ready?.oxxoMaxMxn ?? null;
  const oxxoOver = quoted !== null && oxxoMax !== null && quoted.chargedMxn > oxxoMax;
  // Con Mercado Pago es Mercado Pago, o la tarjeta de Stripe si courseWallets la ofrece y el alumno la eligió. Si no, y el
  // total pasa del tope de OXXO, la forma de pago elegida cae a tarjeta sin tocar lo que el alumno había escogido
  const effectiveMethod: CartMethod = withMercadoPago
    ? withWallets && method === 'card'
      ? 'card'
      : 'mercadopago'
    : !withHosted
      ? 'card'
      : oxxoOver && method === 'oxxo'
        ? 'card'
        : method;

  const remove = (productId: string, title: string) => {
    removeFromCart(productId);
    setFailure(null);
    setChanged(false);
    setAnnounce(text.screen.removed(title));
    document.querySelector<HTMLElement>('#contenido h1')?.focus();
  };

  // Con Apple Pay y Google Pay se paga con sus botones. Ir a pagar solo sale si además existe la página de Stripe
  const byButtons = effectiveMethod === 'card' && !withHosted;
  const walletShown = directKey !== null && walletAsked && quoted !== null && !free;

  const pay = async (discard: WaitingVoucher | null = null) => {
    if (busy || quoted === null) return;
    setBusy(true);
    setFailure(null);
    setChanged(false);
    const result = await start({
      productIds: quoted.lines.map((line) => line.productId),
      method: effectiveMethod,
      couponCode: quoted.couponCode,
      expectedTotalCents: quoted.amountCents,
      ...(quoted.creditsMxn > 0 ? { useCredits: true } : {}),
      ...(discard ? { discardCheckoutId: discard.id } : {}),
    });
    if (result.ok) {
      if (result.kind === 'open') {
        redirect(result.url);
        return;
      }
      if (result.kind === 'paid') {
        void navigate(`${resultPath}?carrito=${result.checkoutId}`);
        return;
      }
      const voucher = result.kind === 'pending_payment' && result.voucher === true;
      if (voucher || discard) setBusy(false);
      showPending(result.checkoutId, voucher, discard);
      return;
    }
    setBusy(false);
    showFailure(result, discard);
  };

  // El alumno pidió cancelar una ficha y no se pudo confirmar. Se queda aquí, con su carrito y el camino a ese pago
  const showNotDiscarded = (voucher: WaitingVoucher) => {
    setFailureText(null);
    setWaiting({ ...voucher, failed: true });
  };

  // Ya había un pago en espera de esta misma compra. Uno en camino se sigue en la pantalla de resultado. Una ficha sin
  // pagar se puede seguir o cancelar, así que se pregunta aquí
  const showPending = (checkoutId: string, voucher: boolean, discard: WaitingVoucher | null) => {
    if (!voucher) {
      if (discard?.id === checkoutId) {
        showNotDiscarded(discard);
        return;
      }
      void navigate(`${resultPath}?carrito=${checkoutId}`);
      return;
    }
    setFailureText(null);
    setWaiting({ kind: 'checkout', id: checkoutId });
  };

  const discardWaiting = (voucher: WaitingVoucher) => {
    if (walletShown) {
      // Los botones piden otra vez su sesión, ahora con la ficha descartada
      setWaiting(null);
      setDiscarded(voucher);
      return;
    }
    void pay(voucher);
  };

  const showFailure = (
    result: Extract<CartCheckoutResult, { ok: false }>,
    discard: WaitingVoucher | null,
  ) => {
    // Cualquier falla al cancelar conserva el camino para ver ese pago, junto con lo que diga la falla
    const keepWaiting = () => {
      if (discard) setWaiting({ ...discard, failed: true });
    };
    if (result.reason === 'price_changed') {
      setChanged(true);
      // Con los botones no hace falta. Al llegar el total nuevo piden otra vez su sesión con la ficha descartada
      if (!walletShown) keepWaiting();
      q.reload();
      return;
    }
    if (result.reason === 'coupon_invalid') {
      setFailure(text.coupon.reasons[result.couponReason ?? 'not_found']);
      if (!walletShown) keepWaiting();
      q.reload();
      return;
    }
    if (result.waiting) {
      setFailureText(null);
      setWaiting(result.waiting);
      return;
    }
    if (discard && ['pending_overlap', 'provider', 'failed'].includes(result.reason)) {
      showNotDiscarded(discard);
      return;
    }
    setFailure(text.pay.failures[result.reason]);
    keepWaiting();
    if (
      result.reason === 'already_owned' ||
      result.reason === 'unavailable' ||
      result.reason === 'no_price' ||
      result.reason === 'cart_overlap' ||
      result.reason === 'method_limit' ||
      result.reason === 'min_charge' ||
      result.reason === 'too_many_items'
    ) {
      q.reload();
    }
  };

  // El seguimiento que entra sin costo con lo que se cobra. Con dos cursos o más se dice de cuál es
  const perkText = courseDetailLaneText.cart.perks;
  const perks = ready
    ? notes.flatMap((note) =>
        [perkText.whatsapp, ...(note.tier === 'group' ? [perkText.live] : [])].map((perk) =>
          notes.length > 1 ? perkText.of(perk, note.subjectTitle) : perk,
        ),
      )
    : [];

  const header = <ScreenHeader title={text.screen.title} />;

  if (ids.length === 0) {
    return (
      <>
        {header}
        <EmptyPurchase
          icon={ShoppingCart}
          title={text.screen.empty.title}
          description={text.screen.empty.description}
        >
          <Button asChild>
            <Link to={catalogPath}>{text.screen.empty.action}</Link>
          </Button>
        </EmptyPurchase>
        <p role="status" className="sr-only">
          {spoken}
        </p>
      </>
    );
  }

  const flaggedCount = ready?.flagged.length ?? 0;
  const blocking = ready?.blocking ?? null;
  const blockText = blocking
    ? blocking.kind === 'too_many_items'
      ? text.screen.tooMany(blocking.maxItems ?? CART_MAX_LINES)
      : blocking.kind === 'min_charge'
        ? blocking.minChargeMxn !== null
          ? blocking.credits && blocking.credits.usableMxn > 0
            ? text.screen.minChargeCredits(price(blocking.minChargeMxn))
            : text.screen.minCharge(price(blocking.minChargeMxn))
          : text.pay.failures.min_charge
        : text.screen.invalid
    : null;
  const canPay = quoted !== null && blocking === null && !busy && !q.refreshing;

  return (
    <>
      {header}
      <p role="status" className="sr-only">
        {spoken}
      </p>
      {/* A la izquierda lo que lleva y debajo lo que incluye. A la derecha la cuenta, el cupón, la forma de pago y el botón.
          En el teléfono la cuenta va justo después de lo que lleva. La segunda fila toma lo que sobra, para que una cuenta
          larga no abra un hueco entre las dos tarjetas de la izquierda. Las dos columnas salen cuando alcanza el espacio de
          la pantalla y no el de la ventana, porque con el menú abierto la lista quedaría más angosta que la cuenta */}
      <div className="@container">
        <StoreBackLink className="mb-2 max-sm:-mt-5 max-sm:mb-0" />
        <div className="flex flex-col gap-4 max-sm:gap-3 @[52rem]:grid @[52rem]:grid-cols-[minmax(0,1fr)_22.5rem] @[52rem]:grid-rows-[auto_1fr] @[52rem]:items-start @[60rem]:grid-cols-[minmax(0,1fr)_25rem]">
          <section
            aria-label={text.screen.linesLabel}
            className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface p-5 max-sm:gap-2 max-sm:py-4"
          >
            <div className="flex flex-col gap-1">
              <h2 className="m-0 text-lg font-bold text-heading">{text.screen.introTitle}</h2>
              <p className="m-0 max-w-[70ch] text-sm text-pretty text-fg-muted">
                {text.screen.intro} <span className="max-sm:hidden">{text.screen.introAccess}</span>
              </p>
            </div>
            {view === null && !guest ? <LoadingState label={text.screen.loading} /> : null}
            {view?.status === 'error' ? (
              view.reason === 'device' ? (
                <ErrorState
                  title={text.screen.device.title}
                  description={text.screen.device.description}
                />
              ) : (
                <ErrorState
                  title={text.screen.error.title}
                  description={text.screen.error.description}
                  onRetry={q.reload}
                />
              )
            ) : null}
            {flaggedCount > 0 ? (
              <p role="status" className="m-0 text-sm font-semibold text-warning">
                {text.screen.flagsSummary(flaggedCount)}
              </p>
            ) : null}
            {guest || view?.status === 'ready' || view?.status === 'error' ? (
              <ul
                aria-busy={q.refreshing}
                className="m-0 flex list-none flex-col divide-y divide-line border-t border-line p-0"
              >
                {lines.map((line) => (
                  <CartLineItem key={line.productId} line={line} onRemove={remove} />
                ))}
              </ul>
            ) : null}
            {ready ? <CartSupportMessages notes={notes} /> : null}
          </section>

          <aside
            aria-label={text.screen.summaryLabel}
            className="flex flex-col gap-4 @[52rem]:col-start-2 @[52rem]:row-span-2 @[52rem]:row-start-1 @[52rem]:[@media(min-height:700px)]:sticky @[52rem]:[@media(min-height:700px)]:top-[calc(var(--spacing-topbar)+1.5rem)]"
          >
            {guest ? (
              <>
                <div className={summaryCard}>
                  <h2 className="m-0 text-lg font-bold text-fg">{text.guest.title}</h2>
                  <p className="m-0 text-sm text-fg-muted">{text.guest.body}</p>
                  <Button asChild>
                    <Link to={accessLaneText.paths.signIn} state={{ from: text.paths.cart }}>
                      {text.guest.signIn}
                    </Link>
                  </Button>
                  <Button asChild variant="secondary">
                    <Link to={accessLaneText.paths.signUp} state={{ from: text.paths.cart }}>
                      {text.guest.signUp}
                    </Link>
                  </Button>
                  <AcceptedPayments
                    mercadoPago={withMercadoPago}
                    wallets={withWallets}
                    className="border-t border-line pt-4"
                  />
                </div>
                {savings ? <SavingsNote savings={savings} /> : null}
              </>
            ) : ready ? (
              <>
                {/* Una sola tarjeta con el cupón, el total y la forma de pago. Lo que lleva ya está en la lista, no se repite.
                  El nombre ya lo dice la vista */}
                <CartPanel
                  headingId="carrito-resumen"
                  titleHidden
                  className="rounded-lg px-5 py-5 max-sm:pt-4"
                >
                  <div className="flex flex-col gap-4 max-sm:gap-3">
                    <CouponBox
                      appliedCode={couponCode}
                      problem={ready.couponProblem}
                      busy={q.refreshing}
                      onApply={(code) => {
                        const next = code.toUpperCase();
                        // El mismo código después de un error se vuelve a preguntar
                        if (next === requested) q.reload();
                        setRequested(next);
                        setAnnounce('');
                        setFailure(null);
                      }}
                      onRemove={() => {
                        setRequested(null);
                        saveCartCoupon(null);
                        setAnnounce(text.coupon.removed);
                      }}
                    />
                    {quoted || short ? (
                      <CreditsBox
                        credits={quoted ? quoted.credits : (short?.credits ?? null)}
                        hasCoupon={couponCode !== null}
                        appliedMxn={quoted?.creditsMxn ?? 0}
                        asked={q.refreshing ? useCredits : null}
                        busy={q.refreshing}
                        onChange={(on) => {
                          setUseCredits(on);
                          setFailure(null);
                          setChanged(false);
                          setAnnounce(on ? text.credits.added : text.credits.removed);
                        }}
                      />
                    ) : null}
                    {quoted ? <SummaryBlock quote={quoted} changed={changed} /> : null}
                    {blockText ? (
                      <p
                        role="status"
                        className="m-0 rounded-md bg-warning-soft p-3 text-sm text-warning"
                      >
                        {blockText}
                      </p>
                    ) : null}
                    {quoted && free ? (
                      <p className="m-0 rounded-md bg-success-soft p-3 text-sm text-success">
                        {text.pay.freeNote}
                      </p>
                    ) : null}
                    {quoted && canCharge && !free ? (
                      <MethodPicker
                        value={effectiveMethod}
                        brand={brand}
                        onChange={(next, nextBrand) => {
                          if (nextBrand) setBrand(nextBrand);
                          setWalletAsked(next === 'card');
                          // De Apple Pay a Google Pay no cambia nada de lo que se cobra ni la sesión ya pedida
                          if (next === effectiveMethod) return;
                          setMethod(next);
                          // El sí a cancelar vale para ese intento. Al volver a los botones no debe viajar sin otro clic
                          setDiscarded(null);
                          setFailure(null);
                        }}
                        oxxoMaxMxn={oxxoMax}
                        oxxoOver={oxxoOver}
                        mercadoPago={withMercadoPago}
                        wallets={withWallets}
                        walletsDirect={directKey !== null}
                        stripeHosted={withHosted}
                      />
                    ) : null}
                    {/* Sin total todavía no hay qué elegir, pero sí se dice con qué se paga */}
                    {quoted ? null : (
                      <AcceptedPayments mercadoPago={withMercadoPago} wallets={withWallets} />
                    )}
                  </div>
                  <div className="flex flex-col gap-4 has-[>*:not(:empty)]:mt-4">
                    {/* Sin Mercado Pago la tarjeta ya viene elegida y elegirla otra vez no avisa. Este botón pide los botones */}
                    {directKey &&
                    effectiveMethod === 'card' &&
                    !walletAsked &&
                    quoted &&
                    !free &&
                    blocking === null ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="self-start max-lg:min-h-touch"
                        onClick={() => {
                          setWalletAsked(true);
                        }}
                      >
                        {t.lanes.commerce.purchase.showWallets}
                      </Button>
                    ) : null}
                    {walletShown && blocking === null && !q.refreshing ? (
                      <Suspense fallback={null}>
                        <CourseWalletPay
                          publishableKey={directKey}
                          request={{
                            productIds: quoted.lines.map((line) => line.productId),
                            couponCode: quoted.couponCode,
                            expectedTotalCents: quoted.amountCents,
                            ...(quoted.creditsMxn > 0 ? { useCredits: true } : {}),
                            ...(discarded ? { discardCheckoutId: discarded.id } : {}),
                          }}
                          hosted={withHosted}
                          start={start}
                          onPaid={(checkoutId) => {
                            void navigate(`${resultPath}?carrito=${checkoutId}`);
                          }}
                          onPending={(checkoutId, voucher) => {
                            showPending(checkoutId, voucher, discarded);
                          }}
                          onFailure={(result) => {
                            setFailure(null);
                            showFailure(result, discarded);
                          }}
                        />
                      </Suspense>
                    ) : null}
                    <p
                      role="alert"
                      aria-live="assertive"
                      className="m-0 text-sm text-danger empty:hidden"
                    >
                      {failure}
                      {/* El pago en espera que estorba se ve y se sigue en Mis compras */}
                      {failure === text.pay.failures.pending_overlap ? (
                        <>
                          {' '}
                          <Link
                            to={shellNavText.paths.purchases}
                            className="font-semibold underline underline-offset-4"
                          >
                            {t.lanes.commerce.purchase.seeMyPurchases}
                          </Link>
                        </>
                      ) : null}
                      {/* Lo que ya tiene se abre en Mis cursos */}
                      {failure === text.pay.failures.already_owned ? (
                        <>
                          {' '}
                          <MyCoursesLink className="text-inherit" />
                        </>
                      ) : null}
                    </p>
                    {waiting && quoted ? (
                      <WaitingVoucherNotice
                        voucher={waiting}
                        busy={busy || q.refreshing}
                        failed={waiting.failed === true}
                        onDiscard={() => {
                          discardWaiting(waiting);
                        }}
                      />
                    ) : null}
                    {canCharge || free ? null : (
                      <p role="status" className="m-0 text-sm text-fg-muted">
                        {text.pay.failures.not_configured}
                      </p>
                    )}
                  </div>
                  {/* Va en su lugar, debajo de las formas de pago. Fijo abajo tapaba Apple Pay y Google Pay, y acostado no
                    dejaba ver la cuenta. En el teléfono los espacios de arriba van cortos para que con un producto todo quepa
                    sin bajar */}
                  {byButtons && !free ? null : (
                    <div data-cart-pay="" className="mt-4 max-sm:mt-3">
                      <Button
                        type="button"
                        size="lg"
                        className="w-full"
                        onClick={() => void pay()}
                        disabled={!canPay}
                      >
                        {free
                          ? busy
                            ? text.pay.confirming
                            : text.pay.confirm
                          : busy
                            ? text.pay.submitting
                            : text.pay.submit}
                      </Button>
                    </div>
                  )}
                  <div className="mt-4 flex flex-col gap-4">
                    {quoted === null && blocking === null ? (
                      <p className="m-0 text-sm text-fg-muted">{text.pay.blocked}</p>
                    ) : null}
                    {quoted ? (
                      <p className="m-0 text-sm text-pretty text-fg-muted">
                        {text.pay.accountNote}
                      </p>
                    ) : null}
                    <CartRefundNote />
                  </div>
                </CartPanel>
              </>
            ) : view?.status === 'error' && !q.refreshing ? null : (
              // El aviso de que se está calculando ya lo da la lista. Aquí solo se aparta el lugar. Con un error ya no se
              // está calculando nada, y volver a intentar lo ofrece la lista
              <div aria-hidden className={summaryCard}>
                <LoadingState />
              </div>
            )}
          </aside>

          {guest || ready ? (
            <div className="flex min-w-0 flex-col gap-4">
              <CartBenefits accessMonths={accessMonths} perks={perks} />
              <InviteLine />
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
