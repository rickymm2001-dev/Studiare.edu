// Mis compras. Historial de las compras del alumno en una sola lista, de la más nueva a la más vieja, con fecha, qué
// compró, monto, forma de pago y estado. Con la bandera courseCart prendida las compras con carrito salen en la misma
// lista, una vez cada una y con lo que traen, en lugar de aparte y repetidas (buildPurchases). En
// computadora la lista se lee como tabla y en el teléfono como tarjetas. Cada compra tiene Ver detalle, que la abre en un
// cajón, lista para imprimir. No es un recibo fiscal ni un archivo. Pedir devolución abre su propio cajón desde el
// renglón, que también dice cómo va la solicitud. Debajo, solo si hace falta, la sección de devoluciones, para elegir en una
// compra de varias cosas o leer por qué se rechazó una solicitud. Todo viene del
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
import {
  FileText,
  GraduationCap,
  Layers,
  PackageOpen,
  PlayCircle,
  Printer,
  ReceiptText,
  ShoppingBag,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useId, useRef, useState, type ReactNode } from 'react';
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
import { EmptyPurchase } from '@/features/purchase/EmptyPurchase';
import { InviteLine } from '@/features/purchase/InviteLine';
import { PaymentSlipLink } from '@/features/purchase/PaymentSlipLink';
import { invoicesPath } from '@/features/settings/sections';
import { t } from '@/i18n/es-MX';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { SideDrawer } from '@/ui/components/side-drawer';
import { LoadingState } from '@/ui/states/states';
import { cn } from '@/ui/cn';
import { CourseRefundsSection, RefundDrawer } from './CourseRefundsSection';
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
/** Los enlaces de un renglón. Más bajos solo en computadora y en tabla, porque una tableta también se toca con el dedo */
const ROW_LINK =
  'inline-flex min-h-touch items-center text-left text-sm font-semibold text-primary-ink underline underline-offset-4 @[44rem]:text-right lg:@[44rem]:min-h-8';
/** La fecha de la tabla, con el mes corto para que quepa en un renglón */
const rowDate = (iso: string): string =>
  new Date(iso)
    .toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
    .replace('.', '');
const LINK_CLASS =
  'inline-flex min-h-11 items-center text-sm font-semibold text-primary-ink underline underline-offset-4';

/**
 * Al imprimir el detalle solo sale el detalle. El cajón vive en su propio lugar del body, así que se esconde lo demás del
 * body y el encabezado y el pie del cajón, y el cajón deja de ser fijo y de tener su propio desplazamiento para que una
 * compra larga salga completa. En papel siempre va tinta negra sobre blanco, también con el modo oscuro puesto. Solo existe
 * mientras el detalle está abierto
 */
const PRINT_CSS = `@media print {
  html, body, body[data-scroll-locked] { overflow: visible !important; height: auto !important; background: white !important; }
  body > *:not(:has([data-print-area])) { display: none !important; }
  [role="dialog"]:has([data-print-area]) { position: static !important; display: block !important; width: 100% !important; max-width: none !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; transform: none !important; animation: none !important; }
  [role="dialog"]:has([data-print-area]), [data-print-area] { color-scheme: light; --enarm-surface: white; --enarm-fg: black; --enarm-fg-muted: dimgray; --enarm-line: silver; color: black !important; background: white !important; }
  [role="dialog"] > *:not(:has([data-print-area])) { display: none !important; }
  [role="dialog"] > *:has([data-print-area]) { overflow: visible !important; padding: 0 !important; }
  [data-print-area] [data-print-hide] { display: none !important; }
}`;

/**
 * La lista toma forma de tabla cuando su propio espacio alcanza, no por el ancho de la ventana, porque el menú se pliega. En
 * medio (una tableta, o 1024 px con el menú abierto) cada compra ocupa dos renglones, con la fecha sobre la forma de pago y
 * el monto sobre el estado
 */
const MID_GRID =
  '@[44rem]:@max-[60rem]:grid @[44rem]:@max-[60rem]:grid-cols-[minmax(0,1fr)_9rem_6.5rem_8.5rem] @[44rem]:@max-[60rem]:items-center @[44rem]:@max-[60rem]:gap-x-4 @[44rem]:@max-[60rem]:gap-y-1';
const ROW_GRID =
  '@[60rem]:grid @[60rem]:grid-cols-[minmax(0,1fr)_7.5rem_6.5rem_7.5rem_6.5rem_9rem] @[60rem]:items-center @[60rem]:gap-x-3 @[68rem]:grid-cols-[minmax(0,1fr)_7.5rem_6.5rem_7.5rem_6.5rem_13.5rem]';
/**
 * En el teléfono el monto va a la derecha del nombre, y la fecha, la forma de pago y el estado en una sola fila que puede
 * bajar. El hueco de ::before parte el renglón
 */
const PHONE_FLOW =
  '@max-[44rem]:flex-row @max-[44rem]:flex-wrap @max-[44rem]:gap-x-3 @max-[44rem]:gap-y-1.5 @max-[44rem]:before:order-2 @max-[44rem]:before:basis-full';

const KIND_ICONS: Record<PurchaseItem['kind'], LucideIcon> = {
  lesson: PlayCircle,
  block: Layers,
  subject: GraduationCap,
  plan: FileText,
};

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
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className="m-0 font-semibold text-fg">{value}</dd>
    </div>
  );
}

/** Lo que trae una compra de varias cosas. Clase, unidad o curso con su nombre, y su estado si no es el de la compra */
function ItemList({ purchase, label }: { purchase: Purchase; label: string }) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-fg">
      {purchase.items.map((item) => (
        <li key={item.orderId} className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-fg-muted">{text.kinds[item.kind]}</span>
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

/** Si lo de una compra no cabe en su renglón. Varias cosas por devolver o con solicitud, o un rechazo con su motivo */
function needsSection(refunds: readonly Refund[]): boolean {
  const open = refunds.filter((refund) => refund.canRequest || refund.requestStatus !== null);
  return open.length > 1 || open.some((refund) => refund.requestStatus === 'rejected');
}

/** Las órdenes cuya devolución ya dice su propio renglón, para no repetirlas abajo */
function saidInRow(
  purchases: readonly Purchase[],
  refundByOrder: ReadonlyMap<string, Refund>,
): ReadonlySet<string> {
  return new Set(
    purchases.flatMap((purchase) => {
      const refunds = purchase.items.flatMap((item) => refundByOrder.get(item.orderId) ?? []);
      return needsSection(refunds) ? [] : refunds.map((refund) => refund.orderId);
    }),
  );
}

/** Lo que se puede hacer con la devolución de una compra. Manda la solicitud que ya existe sobre la que se puede pedir */
function refundOf(purchase: Purchase, refundByOrder: ReadonlyMap<string, Refund>) {
  const refunds = purchase.items.flatMap((item) => refundByOrder.get(item.orderId) ?? []);
  const requested = refunds.find((refund) => refund.requestStatus !== null);
  if (requested?.requestStatus)
    return {
      kind: 'requested' as const,
      status: requested.requestStatus,
      // Con una sola cosa y sin rechazo el renglón lo dice todo. Lo demás se ve en la sección de devoluciones
      inSection: needsSection(refunds),
    };
  const [first, second] = refunds.filter((refund) => refund.canRequest);
  if (!first) return null;
  // Con varias cosas por devolver el alumno elige cuál en la sección de devoluciones
  return second
    ? { kind: 'choose' as const }
    : { kind: 'ask' as const, refund: first, deadlineOn: first.deadlineOn };
}

/** Un dato del renglón. Su nombre solo lo lee el lector de pantalla. En tabla ya va en el encabezado */
function Cell({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('min-w-0 @max-[44rem]:order-3', className)}>
      <dt className="sr-only">{label}</dt>
      <dd className="m-0 text-sm text-inherit">{children}</dd>
    </div>
  );
}

function PurchaseRow({
  purchase,
  refundByOrder,
  onDetail,
  onRefund,
}: {
  purchase: Purchase;
  refundByOrder: ReadonlyMap<string, Refund>;
  onDetail: () => void;
  onRefund: (refund: Refund) => void;
}) {
  const titleId = useId();
  const title = purchaseTitle(purchase);
  const refund = refundOf(purchase, refundByOrder);
  // Una ficha se paga días después. Si se pagó el mismo día, la fecha de compra ya lo dice
  const paidOn =
    purchase.paidAt !== null && longDate(purchase.paidAt) !== longDate(purchase.createdAt)
      ? longDate(purchase.paidAt)
      : null;
  const [only, more] = purchase.items;
  const Icon = more ? ShoppingBag : only ? KIND_ICONS[only.kind] : PackageOpen;
  return (
    <li className="flex flex-col gap-3 p-4 transition-colors duration-(--enarm-t-fast) hover:bg-muted/55 @[44rem]:px-5">
      <div className={cn('flex flex-col gap-3', PHONE_FLOW, MID_GRID, ROW_GRID)}>
        <div className="flex min-w-0 items-start gap-3 @max-[44rem]:order-1 @max-[44rem]:flex-1 @max-[44rem]:basis-0 @[44rem]:@max-[60rem]:row-span-2">
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary-ink"
          >
            <Icon strokeWidth={1.75} className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3 id={titleId} className="m-0 text-base font-semibold wrap-anywhere text-fg">
              {title}
            </h3>
            {only && !more ? (
              <p className="m-0 text-sm text-fg-muted">{text.kinds[only.kind]}</p>
            ) : null}
            {more ? <ItemList purchase={purchase} label={text.itemsLabel(title)} /> : null}
            {purchase.status === 'pending' && purchase.due ? (
              <p className="m-0 text-sm text-warning">
                {text.detail.payBefore} {longDate(purchase.due)}
              </p>
            ) : null}
            {paidOn ? <p className="m-0 text-sm text-fg-muted">{text.paidOn(paidOn)}</p> : null}
            {refund?.kind === 'ask' && refund.deadlineOn ? (
              <p className="m-0 text-sm text-fg-muted">
                {commerceLaneText.refunds.deadline(longDate(`${refund.deadlineOn}T12:00:00`))}
              </p>
            ) : null}
            {refund?.kind === 'requested' && !refund.inSection ? (
              <p className="m-0 text-sm text-fg">
                {commerceLaneText.refunds.status[refund.status]}
              </p>
            ) : null}
          </div>
        </div>
        <dl className="m-0 contents">
          <Cell
            label={text.boughtLabel}
            className="@[44rem]:@max-[60rem]:col-start-2 @[44rem]:@max-[60rem]:row-start-1"
          >
            {rowDate(purchase.createdAt)}
          </Cell>
          <Cell
            label={text.amount}
            className="font-semibold whitespace-nowrap tabular-nums @max-[44rem]:order-1 @[44rem]:@max-[60rem]:col-start-3 @[44rem]:@max-[60rem]:row-start-1 @[60rem]:[&>dd]:text-right"
          >
            {price(purchase.chargedMxn)}
          </Cell>
          <Cell
            label={text.method}
            className="@[44rem]:@max-[60rem]:col-start-2 @[44rem]:@max-[60rem]:row-start-2 @[60rem]:pl-3"
          >
            {methodLabel(purchase)}
          </Cell>
          <Cell
            label={text.detail.status}
            className="@[44rem]:@max-[60rem]:col-start-3 @[44rem]:@max-[60rem]:row-start-2"
          >
            <Badge variant={statusVariant(purchase.status)}>{statusLabel(purchase.status)}</Badge>
          </Cell>
        </dl>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 @max-[44rem]:order-4 @max-[44rem]:basis-full @[44rem]:flex-col @[44rem]:items-end @[68rem]:flex-row @[68rem]:flex-nowrap @[68rem]:items-center @[68rem]:justify-end @[44rem]:@max-[60rem]:col-start-4 @[44rem]:@max-[60rem]:row-span-2 @[44rem]:@max-[60rem]:row-start-1">
          {/* En una compra en espera lo que toca es ver ese pago, así que el botón es ese y el detalle va de enlace */}
          {purchase.status === 'pending' ? (
            <>
              <Button asChild variant="tint" size="sm" className="max-lg:min-h-touch">
                <Link to={waitingPath(purchase)}>
                  {commerceLaneText.purchase.waitingVoucher.follow}
                </Link>
              </Button>
              <button
                type="button"
                className={cn(ROW_LINK, 'cursor-pointer')}
                onClick={onDetail}
                aria-label={text.seeDetailFor(title)}
              >
                {text.seeDetail}
              </button>
            </>
          ) : (
            <Button
              variant="tint"
              size="sm"
              className="max-lg:min-h-touch"
              onClick={onDetail}
              aria-label={text.seeDetailFor(title)}
            >
              {text.seeDetail}
            </Button>
          )}
          {refund?.kind === 'ask' ? (
            <button
              type="button"
              aria-describedby={titleId}
              className={cn(ROW_LINK, 'cursor-pointer')}
              onClick={() => {
                onRefund(refund.refund);
              }}
            >
              {text.refundAvailable}
            </button>
          ) : refund && (refund.kind === 'choose' || refund.inSection) ? (
            <a href="#devoluciones" className={ROW_LINK}>
              {refund.kind === 'requested' ? text.refundRequested : text.refundAvailable}
            </a>
          ) : null}
        </div>
      </div>
      {purchase.status === 'pending' && purchase.source === 'cart' ? (
        <DiscardVoucherAction
          checkoutId={purchase.id}
          productIds={purchase.items.map((item) => item.productId)}
        />
      ) : null}
    </li>
  );
}

/**
 * El detalle de una compra, dentro del cajón y listo para imprimir. Lo mismo que la lista y además el precio y lo cobrado
 * de cada cosa, el descuento del cupón y el folio. No es una factura y lo dice
 */
function PurchaseDetail({
  purchase,
  slip,
}: {
  purchase: Purchase;
  /** El enlace a la ficha de esta compra. null si el servidor no lo guardó, undefined mientras se lee */
  slip: PaymentInstructions | null | undefined;
}) {
  const copy = text.detail;
  const paid = purchase.paidAt !== null;
  // Solo una compra que espera una ficha de OXXO o una transferencia de Stripe tiene algo que abrir
  const awaitsSlip = isAwaitingSlip(purchase);
  return (
    <div data-print-area="" className="flex flex-col gap-6">
      <style>{PRINT_CSS}</style>
      {/* El encabezado del cajón no se imprime. En papel el detalle lleva el suyo */}
      <p aria-hidden className="m-0 hidden text-lg font-bold print:block">
        {copy.brand}. {copy.title}
      </p>
      <dl className="m-0 grid grid-cols-2 gap-4">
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
                  <td className="py-2 pr-3 text-right tabular-nums">{price(item.listPriceMxn)}</td>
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
        <div className="flex items-baseline gap-4 text-lg font-bold">
          <dt>{purchase.status === 'pending' ? copy.totalPending : copy.total}</dt>
          <dd className="m-0 tabular-nums">{price(purchase.chargedMxn)}</dd>
        </div>
      </dl>
      <p className="m-0 text-sm text-fg-muted">{copy.notInvoice}</p>
    </div>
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
  const [asking, setAsking] = useState<Refund | null>(null);
  // Cuántas se pidieron desde un renglón. Al subir, la sección de devoluciones se vuelve a leer y dice lo mismo
  const [asked, setAsked] = useState(0);
  const sentNotice = useRef<HTMLParagraphElement>(null);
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
  // Lo que el renglón ya dice no se repite en la sección de devoluciones
  const inRow = saidInRow(purchases, refundByOrder);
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
      <EmptyPurchase icon={ReceiptText} title={text.emptyTitle} description={text.emptyBody}>
        <Button asChild>
          <Link to={catalogPath}>{text.goToCatalog}</Link>
        </Button>
        {refundsPolicy}
      </EmptyPurchase>
    );
  } else {
    body = (
      <div className="@container relative overflow-hidden rounded-lg border border-line bg-surface">
        <h2 className="sr-only">{text.listLabel}</h2>
        {/* Los nombres de las columnas. Cada renglón ya trae los suyos para el lector de pantalla */}
        <div
          aria-hidden
          className={cn(
            'hidden bg-muted px-5 py-2.5 text-sm font-semibold text-fg-muted',
            ROW_GRID,
          )}
        >
          <span>{text.detail.itemsCaption}</span>
          <span>{text.boughtLabel}</span>
          <span className="text-right">{text.amount}</span>
          <span className="pl-3">{text.method}</span>
          <span>{text.detail.status}</span>
          <span />
        </div>
        <ul
          aria-label={text.listLabel}
          className="m-0 flex list-none flex-col divide-y divide-line p-0"
        >
          {purchases.map((purchase) => (
            <PurchaseRow
              key={purchase.id}
              purchase={purchase}
              refundByOrder={refundByOrder}
              onDetail={() => {
                setDetailId(purchase.id);
              }}
              onRefund={setAsking}
            />
          ))}
        </ul>
      </div>
    );
  }

  const slip =
    detail === null || slips.state.status === 'loading'
      ? undefined
      : instructionsOfOrders(
          slipList,
          detail.items.map((item) => item.orderId),
        );

  return (
    <div className="flex flex-col gap-4">
      <ScreenHeader title={text.title} />
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <MyCoursesTabs />
        {/* Sin compras no hay de qué pedir factura, y la política ya va debajo del botón del aviso */}
        {empty ? null : (
          <nav aria-label={text.linksLabel} className="flex flex-wrap items-center gap-x-5 gap-y-1">
            {refundsPolicy}
            <Button asChild variant="light" className="sm:text-sm lg:min-h-10">
              <Link to={INVOICE_REQUEST_PATH}>
                <ReceiptText aria-hidden />
                {text.invoice}
              </Link>
            </Button>
          </nav>
        )}
      </div>
      {body}
      {/* Siempre está, vacío, para que el lector de pantalla diga el texto cuando llega. Al mandar la solicitud recibe el
          foco, porque el botón que abrió el cajón ya no existe */}
      <p
        ref={sentNotice}
        role="status"
        tabIndex={-1}
        className={
          asked > 0 ? 'm-0 rounded-md bg-success-soft p-4 text-sm text-success' : 'sr-only'
        }
      >
        {asked > 0 ? commerceLaneText.refunds.sent : null}
      </p>
      {purchases.length > 0 ? <InviteLine /> : null}
      <CourseRefundsSection
        key={asked}
        loadRefunds={loadRefunds}
        requestRefund={requestRefund}
        onRequested={refunds.retry}
        shows={(refund) => !inRow.has(refund.orderId)}
      />
      <SideDrawer
        open={detail !== null}
        onClose={() => {
          setDetailId(null);
        }}
        title={text.detail.title}
        hint={detail ? purchaseTitle(detail) : null}
        icon={ReceiptText}
        closeLabel={text.detail.back}
        footer={
          <Button
            className="w-full"
            onClick={() => {
              window.print();
            }}
          >
            <Printer aria-hidden />
            {text.detail.print}
          </Button>
        }
      >
        {detail ? <PurchaseDetail purchase={detail} slip={slip} /> : null}
      </SideDrawer>
      <RefundDrawer
        refund={asking}
        request={requestRefund}
        sentNotice={sentNotice}
        onClose={() => {
          setAsking(null);
        }}
        onDone={() => {
          setAsking(null);
          setAsked((count) => count + 1);
          refunds.retry();
        }}
      />
    </div>
  );
}
