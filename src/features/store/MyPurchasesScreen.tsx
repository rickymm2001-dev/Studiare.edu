// Mis compras. Historial de las compras del alumno en una sola lista, de la más nueva a la más vieja, con fecha, qué
// compró, monto, forma de pago y estado. Con la bandera courseCart prendida las compras con carrito salen en la misma
// lista, una vez cada una y con lo que traen, en lugar de aparte y repetidas (buildPurchases). Cada compra tiene Ver
// detalle, que la muestra en pantalla lista para imprimir. No es un recibo fiscal ni un archivo. Debajo va la sección
// de devoluciones, y cada compra con solicitud o con devolución posible lleva un enlace hacia ella. Todo viene del
// servidor y nada se calcula aquí. Arriba de la lista van a la vista Pedir factura, que lleva a la tarjeta Facturas de
// Configuración, y la política de devoluciones. El detalle de una compra en espera con OXXO o SPEI trae el botón que
// abre su ficha cuando el servidor guardó el enlace, y si no, dice dónde están los datos para pagar. En la lista, una
// compra en espera lleva a ver cómo va ese pago y, si viene del carrito, a cancelarla (DiscardVoucherAction). Lo pagado
// con Apple Pay o Google Pay lo dice en la forma de pago, con la billetera que guardó el aviso de Stripe
// (my_purchase_wallets). Si esa lectura falla, dice Tarjeta como antes.
//
// Solo salen las compras que cuentan. Las pagadas, las devueltas, las que están en aclaración y las que de verdad esperan
// un pago (una ficha de OXXO o una transferencia). Un intento que el alumno dejó a medias, canceló o dejó vencer no sale,
// para que cambiar de forma de pago no le llene el historial de «Pendiente» y «Cancelada»
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { MyCourseRefundsResult } from '@/data/catalog/courseRefunds';
import {
  hasHostedInstructions,
  instructionsOfOrders,
  type PaymentInstructions,
} from '@/data/catalog/paymentInstructions';
import { buildPurchases, type Purchase, type PurchaseItem } from '@/data/commerce/myPurchases';
import type { PaymentWallet } from '@/data/commerce/myPurchaseWallets';
import { longDate } from '@/features/billing/planState';
import { DiscardVoucherAction } from '@/features/cart/DiscardVoucherAction';
import { PaymentSlipLink } from '@/features/purchase/PaymentSlipLink';
import { invoicesPath } from '@/features/settings/sections';
import { t } from '@/i18n/es-MX';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { CourseRefundsSection } from './CourseRefundsSection';
import { defaultLoadCheckouts, type LoadCheckouts } from './checkoutsLoader';
import {
  defaultLoadOrders,
  defaultLoadPaymentInstructions,
  defaultLoadRefunds,
  defaultRequestRefund,
  type LoadOrders,
  type LoadPaymentInstructions,
  type LoadRefunds,
  type RequestRefund,
} from './loaders';
import { MyCoursesTabs } from './MyCoursesTabs';
import { LoadFailed } from './parts';
import { catalogPath } from './paths';
import { useLoaded } from './useLoaded';
import { defaultLoadPurchaseWallets, type LoadPurchaseWallets } from './walletsLoader';

const text = commerceLaneText.myPurchases;
const methods = commerceLaneText.purchase.methods;
/** El mismo formato del catálogo, el carrito y el resultado de la compra */
const price = (mxn: number): string => t.billing.price(mxn);

/** Dónde se pide la factura de un pago. La tarjeta Facturas vive en Configuración, en Perfil, y el enlace lleva a ella */
const INVOICE_REQUEST_PATH = invoicesPath();
const LINK_CLASS = 'inline-flex min-h-11 items-center text-sm underline underline-offset-4';

/**
 * Al imprimir el detalle solo sale el detalle. La barra de la app y lo demás de la pantalla se esconden desde aquí,
 * sin tocar el armazón, y los botones del detalle tampoco se imprimen. Solo existe mientras el detalle está abierto
 */
const PRINT_CSS = `@media print {
  body * { visibility: hidden !important; }
  [data-print-area], [data-print-area] * { visibility: visible !important; }
  [data-print-area] { position: absolute; top: 0; left: 0; width: 100%; margin: 0; padding: 0; border: 0; box-shadow: none; }
  [data-print-area] [data-print-hide] { display: none !important; }
}`;

type Refund = Extract<MyCourseRefundsResult, { ok: true }>['refunds'][number];

const statusLabel = (status: string): string =>
  (text.status as Record<string, string>)[status] ?? status;
const WALLET_LABELS: Record<PaymentWallet, string> = {
  apple_pay: methods.applePay.label,
  google_pay: methods.googlePay.label,
};
/** La forma de pago. Apple Pay y Google Pay se cobran como tarjeta, y entonces se dice la billetera */
const methodLabel = ({ method, wallet }: Pick<Purchase, 'method' | 'wallet'>): string =>
  method === 'card' && wallet
    ? WALLET_LABELS[wallet]
    : method === 'card' || method === 'oxxo' || method === 'spei' || method === 'mercadopago'
      ? methods[method].label
      : method === 'credits'
        ? text.creditsMethod
        : text.noMethod;
const statusVariant = (status: string) =>
  status === 'paid'
    ? ('success' as const)
    : status === 'pending'
      ? ('warning' as const)
      : ('neutral' as const);

const itemTitle = (item: PurchaseItem): string => item.title ?? text.untitled;

/** Cómo se llama la compra en la lista. Lo que trae, con sus nombres. Con más de dos cosas dice cuántas más */
function purchaseTitle(purchase: Purchase): string {
  const [first, second, ...rest] = purchase.items;
  if (!first) return text.cartItems(purchase.itemCount);
  if (!second) return itemTitle(first);
  return rest.length === 0
    ? `${itemTitle(first)} ${text.and} ${itemTitle(second)}`
    : `${itemTitle(first)}, ${itemTitle(second)} ${text.andMore(rest.length)}`;
}

/** El folio que se le puede dictar a soporte. El principio del identificador de la compra, que no dice nada de nadie */
const referenceOf = (purchase: Purchase): string => purchase.id.slice(0, 8).toUpperCase();

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs font-semibold text-fg-muted">{label}</dt>
      <dd className="m-0 text-sm text-fg">{value}</dd>
    </div>
  );
}

/** Lo que trae una compra de varias cosas. Clase, unidad o curso con su nombre, y su estado si no es el de la compra */
function ItemList({ purchase, label }: { purchase: Purchase; label: string }) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-fg">
      {purchase.items.map((item) => (
        <li key={item.orderId} className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-xs font-semibold text-fg-muted">{text.kinds[item.kind]}</span>
          <span>{itemTitle(item)}</span>
          {item.status !== purchase.status ? (
            <Badge variant={statusVariant(item.status)}>{statusLabel(item.status)}</Badge>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** La pantalla que sigue un pago en espera y dice cómo pagarlo */
const waitingPath = (purchase: Purchase): string =>
  `${commerceLaneText.paths.purchaseResult}?${purchase.source === 'cart' ? 'carrito' : 'orden'}=${purchase.id}`;

/** El enlace a devoluciones de una compra. Manda la solicitud que ya existe sobre la que se puede pedir */
function refundLinkText(purchase: Purchase, refundByOrder: ReadonlyMap<string, Refund>) {
  const refunds = purchase.items.flatMap((item) => refundByOrder.get(item.orderId) ?? []);
  if (refunds.some((refund) => refund.requestStatus !== null)) return text.refundRequested;
  return refunds.some((refund) => refund.canRequest) ? text.refundAvailable : null;
}

function PurchaseRow({
  purchase,
  refundByOrder,
  onDetail,
}: {
  purchase: Purchase;
  refundByOrder: ReadonlyMap<string, Refund>;
  onDetail: () => void;
}) {
  const title = purchaseTitle(purchase);
  const refundText = refundLinkText(purchase, refundByOrder);
  const [only] = purchase.items;
  return (
    <li>
      <Card lift={false} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3 className="m-0 text-base font-bold text-fg">{title}</h3>
            {purchase.items.length === 1 && only ? (
              <p className="m-0 text-xs font-semibold text-fg-muted">{text.kinds[only.kind]}</p>
            ) : null}
          </div>
          <Badge variant={statusVariant(purchase.status)}>{statusLabel(purchase.status)}</Badge>
        </div>
        {purchase.items.length > 1 ? (
          <ItemList purchase={purchase} label={text.itemsLabel(title)} />
        ) : null}
        <dl className="m-0 grid gap-3 sm:grid-cols-4">
          <Detail label={text.boughtLabel} value={longDate(purchase.createdAt)} />
          <Detail label={text.amount} value={price(purchase.chargedMxn)} />
          <Detail label={text.method} value={methodLabel(purchase)} />
          <Detail
            label={purchase.paidAt ? text.paidLabel : text.expiresLabel}
            value={
              purchase.paidAt
                ? longDate(purchase.paidAt)
                : purchase.due
                  ? longDate(purchase.due)
                  : '-'
            }
          />
        </dl>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Button variant="secondary" onClick={onDetail} aria-label={text.seeDetailFor(title)}>
            {text.seeDetail}
          </Button>
          {purchase.status === 'pending' ? (
            <Link to={waitingPath(purchase)} className={`${LINK_CLASS} font-semibold`}>
              {commerceLaneText.purchase.waitingVoucher.follow}
            </Link>
          ) : null}
          {refundText ? (
            <a
              href="#devoluciones"
              className="inline-flex min-h-11 items-center font-semibold text-primary-ink underline underline-offset-4"
            >
              {refundText}
            </a>
          ) : null}
        </div>
        {purchase.status === 'pending' && purchase.source === 'cart' ? (
          <DiscardVoucherAction
            checkoutId={purchase.id}
            productIds={purchase.items.map((item) => item.productId)}
          />
        ) : null}
      </Card>
    </li>
  );
}

/**
 * El detalle de una compra, en pantalla y listo para imprimir. Lo mismo que la lista y además el precio y lo cobrado de
 * cada cosa, el descuento del cupón y el folio. No es una factura y lo dice
 */
function PurchaseDetail({
  purchase,
  slip,
  onClose,
}: {
  purchase: Purchase;
  /** El enlace a la ficha de esta compra. null si el servidor no lo guardó, undefined mientras se lee */
  slip: PaymentInstructions | null | undefined;
  onClose: () => void;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const copy = text.detail;
  const paid = purchase.paidAt !== null;
  // Solo una compra que espera una ficha de OXXO o una transferencia de Stripe tiene algo que abrir
  const awaitsSlip = isAwaitingSlip(purchase);
  return (
    <section aria-labelledby={id} data-print-area="">
      <style>{PRINT_CSS}</style>
      <Card lift={false} className="flex flex-col gap-4 print:border-0 print:p-0 print:shadow-none">
        <div data-print-hide="" className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="secondary" onClick={onClose}>
            {copy.back}
          </Button>
          <Button
            onClick={() => {
              window.print();
            }}
          >
            {copy.print}
          </Button>
        </div>
        <div className="flex flex-col gap-1">
          <p className="m-0 text-xs font-semibold tracking-wide text-fg-muted uppercase">
            {copy.brand}
          </p>
          <h2
            id={id}
            ref={heading}
            tabIndex={-1}
            className="m-0 text-lg font-bold text-fg outline-none"
          >
            {copy.title}
          </h2>
        </div>
        <dl className="m-0 grid gap-3 sm:grid-cols-3">
          <Detail label={copy.reference} value={referenceOf(purchase)} />
          <Detail label={text.boughtLabel} value={longDate(purchase.createdAt)} />
          <Detail label={copy.status} value={statusLabel(purchase.status)} />
          <Detail label={text.method} value={methodLabel(purchase)} />
          {paid && purchase.paidAt ? (
            <Detail label={text.paidLabel} value={longDate(purchase.paidAt)} />
          ) : purchase.due ? (
            <Detail label={copy.payBefore} value={longDate(purchase.due)} />
          ) : null}
        </dl>
        {/* La ficha no se imprime con el detalle. Sin enlace guardado se dice dónde están los datos, sin inventarlos */}
        {awaitsSlip && slip ? (
          <div data-print-hide="">
            <PaymentSlipLink slip={slip} variant="secondary" />
          </div>
        ) : awaitsSlip && slip === null ? (
          <p data-print-hide="" className="m-0 text-sm text-fg-muted">
            {copy.noSlip}
          </p>
        ) : null}
        {purchase.items.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm text-fg">
              <caption className="pb-2 text-left text-xs font-semibold text-fg-muted">
                {copy.itemsCaption}
              </caption>
              <thead>
                <tr className="border-b border-line text-xs text-fg-muted">
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {copy.itemColumn}
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">
                    {copy.listPriceColumn}
                  </th>
                  <th scope="col" className="py-2 text-right font-semibold">
                    {copy.chargedColumn}
                  </th>
                </tr>
              </thead>
              <tbody>
                {purchase.items.map((item) => (
                  <tr key={item.orderId} className="border-b border-line align-top">
                    <th scope="row" className="py-2 pr-3 font-normal">
                      <span className="text-xs font-semibold text-fg-muted">
                        {text.kinds[item.kind]}
                      </span>{' '}
                      <span>{itemTitle(item)}</span>
                      {item.status !== purchase.status ? (
                        <span className="text-xs text-fg-muted"> ({statusLabel(item.status)})</span>
                      ) : null}
                      {item.creditsAppliedMxn > 0 ? (
                        <span className="block text-xs text-fg-muted">
                          {copy.credits(price(item.creditsAppliedMxn))}
                        </span>
                      ) : null}
                    </th>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {price(item.listPriceMxn)}
                    </td>
                    <td className="py-2 text-right tabular-nums">{price(item.chargedMxn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="m-0 text-sm text-fg-muted">{copy.itemsUnknown}</p>
        )}
        <dl className="m-0 flex flex-col items-end gap-1 text-sm text-fg">
          {purchase.discountMxn !== null ? (
            <div className="flex gap-4">
              <dt className="text-fg-muted">{copy.discount}</dt>
              <dd className="m-0 tabular-nums">{price(purchase.discountMxn)}</dd>
            </div>
          ) : null}
          <div className="flex gap-4 font-bold">
            <dt>{purchase.status === 'pending' ? copy.totalPending : copy.total}</dt>
            <dd className="m-0 tabular-nums">{price(purchase.chargedMxn)}</dd>
          </div>
        </dl>
        <p className="m-0 text-xs text-fg-muted">{copy.notInvoice}</p>
      </Card>
    </section>
  );
}

/** Una compra que espera el pago de una ficha de OXXO o de una transferencia SPEI de Stripe */
const isAwaitingSlip = (purchase: Purchase): boolean =>
  purchase.status === 'pending' && hasHostedInstructions(purchase.method);

/** Los enlaces a las fichas, que solo se piden si hay algún pago que las espere */
function usePaymentSlips(needed: boolean, load: LoadPaymentInstructions) {
  return useLoaded(useCallback(() => (needed ? load() : Promise.resolve(null)), [needed, load]));
}

export interface MyPurchasesScreenProps {
  loadOrders?: LoadOrders;
  /** El enlace a la ficha de cada pago en espera. Solo se pide si hay alguno con OXXO o SPEI */
  loadPaymentInstructions?: LoadPaymentInstructions;
  loadRefunds?: LoadRefunds;
  requestRefund?: RequestRefund;
  loadCheckouts?: LoadCheckouts;
  /** Con qué billetera se pagó cada compra (Apple Pay o Google Pay). Un fallo deja Tarjeta */
  loadPurchaseWallets?: LoadPurchaseWallets;
  /** Se pasa en pruebas. Por omisión lee la bandera courseCart */
  cartEnabled?: boolean;
  /** Se pasa en pruebas. Contra esta hora se sabe si una ficha ya venció */
  now?: () => Date;
}

export function MyPurchasesScreen({
  loadOrders = defaultLoadOrders,
  loadRefunds = defaultLoadRefunds,
  requestRefund = defaultRequestRefund,
  loadCheckouts = defaultLoadCheckouts,
  loadPurchaseWallets = defaultLoadPurchaseWallets,
  loadPaymentInstructions = defaultLoadPaymentInstructions,
  cartEnabled = isFeatureEnabled('courseCart'),
  now = () => new Date(),
}: MyPurchasesScreenProps) {
  const [current] = useState(now);
  const [detailId, setDetailId] = useState<string | null>(null);
  const orders = useLoaded(useCallback(() => loadOrders(), [loadOrders]));
  const refunds = useLoaded(useCallback(() => loadRefunds(), [loadRefunds]));
  const checkouts = useLoaded(
    useCallback(
      () => (cartEnabled ? loadCheckouts() : Promise.resolve(null)),
      [cartEnabled, loadCheckouts],
    ),
  );
  const wallets = useLoaded(useCallback(() => loadPurchaseWallets(), [loadPurchaseWallets]));

  const refundByOrder = new Map(
    refunds.state.status === 'ready' && refunds.state.value.ok
      ? refunds.state.value.refunds.map((refund) => [refund.orderId, refund] as const)
      : [],
  );

  const refundsPolicy = (
    <Link to={LEGAL_REFUNDS_PATH} className={LINK_CLASS}>
      {text.refundsPolicy}
    </Link>
  );

  // Las compras con carrito son un extra. Si la función no está en la base, o falla, cada orden sale suelta y no se avisa
  const carts =
    checkouts.state.status === 'ready' && checkouts.state.value?.ok
      ? checkouts.state.value.checkouts
      : [];
  // La billetera también es un extra. Si falla, lo pagado con Apple Pay o Google Pay dice Tarjeta como antes
  const walletById =
    wallets.state.status === 'ready' && wallets.state.value.ok
      ? wallets.state.value.wallets
      : undefined;
  const purchases =
    orders.state.status === 'ready' && orders.state.value.ok
      ? buildPurchases(orders.state.value.orders, carts, current, walletById)
      : [];
  const detail = purchases.find((purchase) => purchase.id === detailId) ?? null;
  // La ficha es un extra. Si no hay pagos en espera no se pide, y si falla el detalle sale igual sin su botón
  const slips = usePaymentSlips(purchases.some(isAwaitingSlip), loadPaymentInstructions);
  const slipList =
    slips.state.status === 'ready' && slips.state.value?.ok ? slips.state.value.instructions : [];

  let body;
  let empty = false;
  // Se espera también a las compras con carrito y a la billetera para que la lista no cambie al llegar
  if (
    orders.state.status === 'loading' ||
    checkouts.state.status === 'loading' ||
    wallets.state.status === 'loading'
  ) {
    body = <LoadingState label={text.loading} />;
  } else if (orders.state.status === 'error' || !orders.state.value.ok) {
    body = <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={orders.retry} />;
  } else if (purchases.length === 0) {
    // Sin compras, el aviso va al centro de la pantalla con su botón y la política debajo (lámina 47 del rediseño)
    empty = true;
    body = (
      <EmptyState
        title={text.emptyTitle}
        description={text.emptyBody}
        className="items-center gap-6 pt-32 pb-10 text-center"
        action={
          <>
            <Button asChild variant="secondary">
              <Link to={catalogPath}>{text.goToCatalog}</Link>
            </Button>
            <div className="-mt-3">{refundsPolicy}</div>
          </>
        }
      />
    );
  } else if (detail) {
    body = (
      <PurchaseDetail
        purchase={detail}
        slip={
          slips.state.status === 'loading'
            ? undefined
            : instructionsOfOrders(
                slipList,
                detail.items.map((item) => item.orderId),
              )
        }
        onClose={() => {
          setDetailId(null);
        }}
      />
    );
  } else {
    body = (
      <ul aria-label={text.listLabel} className="m-0 flex list-none flex-col gap-3 p-0">
        {purchases.map((purchase) => (
          <PurchaseRow
            key={purchase.id}
            purchase={purchase}
            refundByOrder={refundByOrder}
            onDetail={() => {
              setDetailId(purchase.id);
            }}
          />
        ))}
      </ul>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={text.title} />
      <MyCoursesTabs />
      <p className="screen-lead m-0">{text.description}</p>
      {/* Sin compras no hay de qué pedir factura, y la política ya va debajo del botón del aviso */}
      {empty ? null : (
        <nav
          aria-label={text.linksLabel}
          className="-mt-3 flex flex-wrap items-center gap-x-5 gap-y-0"
        >
          <Link
            to={INVOICE_REQUEST_PATH}
            className={`${LINK_CLASS} font-semibold text-primary-ink`}
          >
            {text.invoice}
          </Link>
          {refundsPolicy}
        </nav>
      )}
      {body}
      {/* Con el detalle abierto las devoluciones siguen montadas, para no perder lo que el alumno ya escribió ahí */}
      <div className={detail === null ? 'contents' : 'hidden'}>
        <CourseRefundsSection
          loadRefunds={loadRefunds}
          requestRefund={requestRefund}
          onRequested={refunds.retry}
        />
      </div>
    </div>
  );
}
