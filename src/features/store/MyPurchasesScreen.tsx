// Mis compras. Historial de las compras del alumno, de la más nueva a la más vieja, con fecha, qué compró, monto, forma
// de pago y estado. Con la bandera courseCart prendida suma sus compras con carrito. Debajo va la sección de devoluciones, y
// cada compra con solicitud o con devolución posible lleva un enlace hacia ella. Todo viene del servidor y nada se calcula aquí.
// Arriba de la lista van a la vista Pedir factura, que lleva a la tarjeta Facturas de Configuración, y la política de devoluciones.
//
// Solo salen las compras que cuentan. Las pagadas, las devueltas, las que están en aclaración y las que de verdad esperan
// un pago (una ficha de OXXO o una transferencia). Un intento que el alumno dejó a medias, canceló o dejó vencer no sale,
// para que cambiar de forma de pago no le llene el historial de «Pendiente» y «Cancelada»
import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { MyCourseRefundsResult } from '@/data/catalog/courseRefunds';
import { isAwaitingPayment, upcomingDue, type MyOrder } from '@/data/catalog/myCourses';
import { formatMxn } from '@/data/admin/courses/money';
import { longDate } from '@/features/billing/planState';
import { settingsPath } from '@/features/settings/sections';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { CourseRefundsSection } from './CourseRefundsSection';
import { defaultLoadCheckouts, type LoadCheckouts } from './checkoutsLoader';
import {
  defaultLoadOrders,
  defaultLoadRefunds,
  defaultRequestRefund,
  type LoadOrders,
  type LoadRefunds,
  type RequestRefund,
} from './loaders';
import { LoadFailed } from './parts';
import { catalogPath } from './paths';
import { useLoaded } from './useLoaded';

const text = commerceLaneText.myPurchases;
const methods = commerceLaneText.purchase.methods;

/** Dónde se pide la factura de un pago. La tarjeta Facturas vive en Configuración, en Perfil */
const INVOICE_REQUEST_PATH = settingsPath('perfil');
const LINK_CLASS = 'inline-flex min-h-11 items-center text-sm underline underline-offset-4';

const statusLabel = (status: string): string =>
  (text.status as Record<string, string>)[status] ?? status;
const methodLabel = (method: string | null): string =>
  method === 'card' || method === 'oxxo' || method === 'spei' || method === 'mercadopago'
    ? methods[method].label
    : text.noMethod;
const statusVariant = (status: string) =>
  status === 'paid'
    ? ('success' as const)
    : status === 'pending'
      ? ('warning' as const)
      : ('neutral' as const);

/** Lo que el alumno pagó, aunque después se haya devuelto o esté en aclaración con su banco */
const SETTLED: readonly string[] = ['paid', 'refunded', 'disputed'];

/** Si la compra sale en el historial. Lo que se quedó a medias, se canceló, falló o venció no sale */
const isShown = (order: MyOrder, now: Date): boolean =>
  SETTLED.includes(order.status) || isAwaitingPayment(order, now);

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs font-semibold text-fg-muted">{label}</dt>
      <dd className="m-0 text-sm text-fg">{value}</dd>
    </div>
  );
}

function OrderRow({
  order,
  refund,
  now,
}: {
  order: MyOrder;
  refund: Extract<MyCourseRefundsResult, { ok: true }>['refunds'][number] | undefined;
  now: Date;
}) {
  // Una transferencia SPEI sigue en espera después de su fecha guardada. Una fecha pasada no se dice
  const due = upcomingDue(order.expiresAt, now);
  return (
    <li>
      <Card lift={false} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="m-0 text-base font-bold text-fg">{order.title ?? text.untitled}</h3>
          <Badge variant={statusVariant(order.status)}>{statusLabel(order.status)}</Badge>
        </div>
        <dl className="m-0 grid gap-3 sm:grid-cols-4">
          <Detail label={text.boughtLabel} value={longDate(order.createdAt)} />
          <Detail label={text.amount} value={formatMxn(order.chargedMxn)} />
          <Detail label={text.method} value={methodLabel(order.method)} />
          <Detail
            label={order.paidAt ? text.paidLabel : text.expiresLabel}
            value={order.paidAt ? longDate(order.paidAt) : due ? longDate(due) : '-'}
          />
        </dl>
        {refund && (refund.requestStatus !== null || refund.canRequest) ? (
          <a
            href="#devoluciones"
            className="inline-flex min-h-11 items-center self-start font-semibold text-primary-ink underline underline-offset-4"
          >
            {refund.requestStatus !== null ? text.refundRequested : text.refundAvailable}
          </a>
        ) : null}
      </Card>
    </li>
  );
}

export interface MyPurchasesScreenProps {
  loadOrders?: LoadOrders;
  loadRefunds?: LoadRefunds;
  requestRefund?: RequestRefund;
  loadCheckouts?: LoadCheckouts;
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
  cartEnabled = isFeatureEnabled('courseCart'),
  now = () => new Date(),
}: MyPurchasesScreenProps) {
  const [current] = useState(now);
  const orders = useLoaded(useCallback(() => loadOrders(), [loadOrders]));
  const refunds = useLoaded(useCallback(() => loadRefunds(), [loadRefunds]));
  const checkouts = useLoaded(
    useCallback(
      () => (cartEnabled ? loadCheckouts() : Promise.resolve(null)),
      [cartEnabled, loadCheckouts],
    ),
  );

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

  const shown =
    orders.state.status === 'ready' && orders.state.value.ok
      ? orders.state.value.orders.filter((order) => isShown(order, current))
      : [];

  let body;
  let empty = false;
  if (orders.state.status === 'loading') {
    body = <LoadingState label={text.loading} />;
  } else if (orders.state.status === 'error' || !orders.state.value.ok) {
    body = <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={orders.retry} />;
  } else if (shown.length === 0) {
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
  } else {
    body = (
      <ul aria-label={text.listLabel} className="m-0 flex list-none flex-col gap-3 p-0">
        {shown.map((order) => (
          <OrderRow
            key={order.id}
            order={order}
            refund={refundByOrder.get(order.id)}
            now={current}
          />
        ))}
      </ul>
    );
  }

  // Una compra con carrito y sus órdenes nacen en la misma transacción, así que comparten el instante en que se
  // crearon. my_checkouts no trae el vencimiento ni las órdenes, y por ese instante se sabe si alguna espera pago
  const awaitingSince = new Set(
    shown
      .filter((order) => order.status === 'pending')
      .map((order) => Date.parse(order.createdAt))
      .filter((since) => !Number.isNaN(since)),
  );
  // Las compras con carrito son un extra. Si la función no está en la base, no se muestra nada ni se avisa. Salen las
  // pagadas y las pendientes con alguna orden que de verdad espera pago
  const carts = (
    checkouts.state.status === 'ready' && checkouts.state.value?.ok
      ? checkouts.state.value.checkouts
      : []
  ).filter(
    (cart) =>
      cart.status === 'paid' ||
      (cart.status === 'pending' && awaitingSince.has(Date.parse(cart.createdAt))),
  );

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={text.title} description={text.description} />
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
      {carts.length > 0 ? (
        <section aria-labelledby="compras-carrito" className="flex flex-col gap-3">
          <h2 id="compras-carrito" className="m-0 text-lg font-bold text-fg">
            {text.cartTitle}
          </h2>
          <ul aria-label={text.cartListLabel} className="m-0 flex list-none flex-col gap-3 p-0">
            {carts.map((cart) => (
              <li key={cart.id}>
                <Card lift={false} className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-col gap-1 text-sm">
                    <span className="font-semibold text-fg">
                      {text.cartItems(cart.itemCount)}. {formatMxn(cart.chargedMxn)}
                    </span>
                    <span className="text-fg-muted">
                      {longDate(cart.createdAt)}. {methodLabel(cart.method)}
                      {cart.discountMxn > 0
                        ? `. ${text.cartDiscount(formatMxn(cart.discountMxn))}`
                        : ''}
                    </span>
                  </div>
                  <Badge variant={statusVariant(cart.status)}>{statusLabel(cart.status)}</Badge>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <CourseRefundsSection loadRefunds={loadRefunds} requestRefund={requestRefund} />
    </div>
  );
}
