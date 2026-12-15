// Mis compras. Historial de las compras del alumno, de la más nueva a la más vieja, con fecha, qué compró, monto, forma
// de pago y estado. Con la bandera courseCart prendida suma sus compras con carrito. Debajo va la sección de devoluciones, y
// cada compra con solicitud o con devolución posible lleva un enlace hacia ella. Todo viene del servidor y nada se calcula aquí
import { useCallback } from 'react';
import { Link } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { MyCourseRefundsResult } from '@/data/catalog/courseRefunds';
import type { MyOrder } from '@/data/catalog/myCourses';
import { formatMxn } from '@/data/admin/courses/money';
import { longDate } from '@/features/billing/planState';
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
}: {
  order: MyOrder;
  refund: Extract<MyCourseRefundsResult, { ok: true }>['refunds'][number] | undefined;
}) {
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
            value={
              order.paidAt
                ? longDate(order.paidAt)
                : order.expiresAt
                  ? longDate(order.expiresAt)
                  : '-'
            }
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
}

export function MyPurchasesScreen({
  loadOrders = defaultLoadOrders,
  loadRefunds = defaultLoadRefunds,
  requestRefund = defaultRequestRefund,
  loadCheckouts = defaultLoadCheckouts,
  cartEnabled = isFeatureEnabled('courseCart'),
}: MyPurchasesScreenProps) {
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
    <Link
      to={LEGAL_REFUNDS_PATH}
      className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
    >
      {text.refundsPolicy}
    </Link>
  );

  let body;
  let empty = false;
  if (orders.state.status === 'loading') {
    body = <LoadingState label={text.loading} />;
  } else if (orders.state.status === 'error' || !orders.state.value.ok) {
    body = <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={orders.retry} />;
  } else if (orders.state.value.orders.length === 0) {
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
        {orders.state.value.orders.map((order) => (
          <OrderRow key={order.id} order={order} refund={refundByOrder.get(order.id)} />
        ))}
      </ul>
    );
  }

  // Las compras con carrito son un extra. Si la función no está en la base, no se muestra nada ni se avisa
  const carts =
    checkouts.state.status === 'ready' && checkouts.state.value?.ok
      ? checkouts.state.value.checkouts
      : [];

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={text.title} description={text.description} />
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
      {empty ? null : <div className="self-start">{refundsPolicy}</div>}
    </div>
  );
}
