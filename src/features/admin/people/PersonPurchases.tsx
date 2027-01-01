// Las compras de una persona, en su ficha. Solo lee. Usa el buscador de Ventas por su correo y se queda con las de su
// cuenta, porque el buscador también trae correos parecidos. Devolver, y todo lo que mueve dinero, se hace en Ventas, y el
// enlace lleva la compra en el estado de la navegación y no en la dirección
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { AdminOrder } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import { NO_ORDER_FILTERS, type OrderSearchApi } from '@/data/admin/orders/types';
import { hasPaymentSlip } from '@/data/catalog/myCourses';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Button } from '@/ui/components/button';
import { ResultTable, type ResultColumn } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { text as courseAdminText } from '../courseAdminState';
import { showDate } from '../courseAdminDates';
import { targetState } from '../panelTarget';

const copy = peopleLaneText.purchases;
const orders = courseAdminText.orders;

/** Las que se piden de una vez. Si hay más, se dice y no se suma */
const LIMIT = 50;

type State =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'unavailable' }
  | { status: 'ready'; rows: AdminOrder[]; complete: boolean };

const salesLink = 'font-semibold text-primary-ink underline underline-offset-4';

/** La misma regla de Ventas (OrdersSection) para una pendiente que nadie va a pagar tal como está */
function isUnfinished(order: AdminOrder, now: Date): boolean {
  if (order.status !== 'pending') return false;
  if (order.method === 'card') return true;
  if (order.method !== 'mercadopago' || order.expiresAt === undefined) return false;
  return !hasPaymentSlip(
    { method: order.method, createdAt: order.createdAt, expiresAt: order.expiresAt },
    now,
  );
}

/** Lo cobrado, o lo que falta por cobrar, y debajo los créditos que se aplicaron */
function Amount({ order }: { order: AdminOrder }) {
  const main =
    order.status !== 'pending'
      ? formatMxn(order.chargedMxn)
      : isUnfinished(order, new Date())
        ? orders.notCharged(formatMxn(order.listPriceMxn))
        : orders.toCharge(formatMxn(order.listPriceMxn));
  return (
    <>
      {main}
      {order.creditsAppliedMxn > 0 ? (
        <span className="block text-xs text-fg-muted">
          {orders.credits(formatMxn(order.creditsAppliedMxn))}
        </span>
      ) : null}
    </>
  );
}

const COLUMNS: readonly ResultColumn<AdminOrder>[] = [
  { id: 'product', header: orders.colProduct, title: true, cell: (order) => order.title ?? '—' },
  {
    id: 'date',
    header: orders.colDate,
    className: 'whitespace-nowrap tabular-nums',
    cell: (order) => showDate(order.createdAt),
  },
  {
    id: 'amount',
    header: orders.colAmount,
    className: 'tabular-nums',
    cell: (order) => <Amount order={order} />,
  },
  {
    id: 'status',
    header: orders.colStatus,
    cell: (order) =>
      isUnfinished(order, new Date()) ? orders.unfinished : orders.statuses[order.status],
  },
  {
    id: 'sales',
    header: copy.actions,
    actions: true,
    cell: (order) => (
      <Link
        to={panelsNav.paths.adminSales}
        state={targetState({ orderId: order.id })}
        aria-label={copy.seeFor(order.title ?? '—', showDate(order.createdAt))}
        className={`${salesLink} inline-flex min-h-touch items-center sm:min-h-6`}
      >
        {copy.see}
      </Link>
    ),
  },
];

export function PersonPurchases({ api, person }: { api: OrderSearchApi; person: DirectoryRow }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const email = person.email?.trim() ?? '';

  useEffect(() => {
    if (email === '') return;
    let stopped = false;
    void api.search({ ...NO_ORDER_FILTERS, email }, { limit: LIMIT, offset: 0 }).then((result) => {
      if (stopped) return;
      if (!result.ok) {
        setState({ status: result.reason === 'unavailable' ? 'unavailable' : 'failed' });
        return;
      }
      setState({
        status: 'ready',
        rows: result.value.rows.filter((row) => row.userId === person.userId),
        complete: result.value.total <= result.value.rows.length,
      });
    });
    return () => {
      stopped = true;
    };
  }, [api, email, person.userId, tick]);

  const toSales = (
    <Link to={panelsNav.paths.adminOrders} className={salesLink}>
      {copy.goSales}
    </Link>
  );

  if (email === '') {
    return (
      <p className="text-fg-muted">
        {copy.noEmail} {toSales}
      </p>
    );
  }
  if (state.status === 'loading') return <LoadingState label={copy.loading} />;
  if (state.status === 'unavailable') {
    return (
      <p className="text-fg-muted">
        {copy.unavailable} {toSales}
      </p>
    );
  }
  if (state.status === 'failed') {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert">{copy.failed}</p>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setState({ status: 'loading' });
            setTick((value) => value + 1);
          }}
        >
          {peopleLaneText.retry}
        </Button>
      </div>
    );
  }

  // Los centavos se suman en enteros para no arrastrar decimales
  const paid =
    state.rows
      .filter((row) => row.status === 'paid')
      .reduce((sum, row) => sum + Math.round(row.chargedMxn * 100), 0) / 100;

  return (
    <div className="flex flex-col gap-3">
      {state.rows.length === 0 ? (
        <p className="text-fg-muted">{state.complete ? copy.none : copy.noneShown}</p>
      ) : (
        <ResultTable
          caption={copy.caption}
          rows={state.rows}
          rowKey={(order) => order.id}
          columns={COLUMNS}
        />
      )}
      {state.complete && paid > 0 ? (
        <p className="text-sm font-semibold tabular-nums">{copy.paid(formatMxn(paid))}</p>
      ) : null}
      <p className="text-sm text-fg-muted">
        {state.complete ? copy.refunds : copy.partial} {toSales}
      </p>
    </div>
  );
}
