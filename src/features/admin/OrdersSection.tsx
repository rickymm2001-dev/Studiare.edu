// Las compras, dentro del panel Ventas. Cada una con su alumno, su monto, su método y su estado, con filtro, y aparte el
// historial de avisos de pago, que solo se lee. Lo que pide una decisión sale arriba, en lo que falta por resolver.
// Una pendiente que no tiene ficha (tarjeta, o Mercado Pago antes de sacar la ficha) dice «Sin terminar» y no «Por
// cobrar», porque el alumno abrió la página de pago y no terminó
import { useEffect, useRef, useState } from 'react';
import { hasPaymentSlip } from '@/data/catalog/myCourses';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { COURSE_ADMIN_PAGE_SIZE, type AdminOrder } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import { ORDER_STATUSES, type OrderStatus } from '@/data/admin/courses/schemas';
import { salesInsightsApi } from '@/data/admin/sales/api';
import type { SalesInsightsApi } from '@/data/admin/sales/types';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { ResultTable, type ResultColumn } from '@/ui/components/result-table';
import { SelectField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { FailureNotice, Pager, Panel } from './CourseAdminShared';
import { text, useCourseAdminLoad } from './courseAdminState';
import { showDate } from './courseAdminDates';

const copy = text.orders;

const STATUS_VARIANT: Record<OrderStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  pending: 'warning',
  paid: 'success',
  expired: 'neutral',
  failed: 'danger',
  canceled: 'neutral',
  refunded: 'neutral',
  disputed: 'danger',
};

/**
 * Una pendiente que nadie va a pagar tal como está. Con tarjeta siempre, porque se cobra en el momento. Con Mercado
 * Pago solo cuando el servidor manda el vencimiento y este dice que no hay ficha. Sin ese dato no se supone nada y la
 * compra sigue como pendiente
 */
function isUnfinished(order: AdminOrder, now: Date): boolean {
  if (order.status !== 'pending') return false;
  if (order.method === 'card') return true;
  if (order.method !== 'mercadopago' || order.expiresAt === undefined) return false;
  return !hasPaymentSlip(
    { method: order.method, createdAt: order.createdAt, expiresAt: order.expiresAt },
    now,
  );
}

const methodText = (method: string | null): string =>
  method ? ((copy.methods as Record<string, string>)[method] ?? method) : copy.noMethod;

// El estado de la orden de un incidente, en palabras y en minúsculas para que lea «Orden pagada»
const orderStatusText = (status: string | null): string | null =>
  status ? ((copy.statuses as Record<string, string>)[status] ?? status).toLowerCase() : null;

// El tipo va aparte como insignia, para que no salga «Bloque Bloque de prueba A»
const kindText = (order: AdminOrder): string =>
  (copy.kinds as Record<string, string>)[order.kind] ?? order.kind;

const COLUMNS: readonly ResultColumn<AdminOrder>[] = [
  {
    id: 'product',
    header: copy.colProduct,
    title: true,
    cell: (order) => (
      <span className="flex flex-wrap items-center gap-2">
        <span>{order.title ?? ''}</span>
        <Badge>{kindText(order)}</Badge>
      </span>
    ),
  },
  {
    id: 'date',
    header: copy.colDate,
    className: 'whitespace-nowrap',
    cell: (order) => showDate(order.createdAt),
  },
  {
    id: 'student',
    header: copy.colStudent,
    cell: (order) => (
      <>
        <span className="font-semibold">{order.alias ?? '—'}</span>
        <br />
        <span className="text-fg-muted">{order.email}</span>
      </>
    ),
  },
  {
    id: 'amount',
    header: copy.colAmount,
    cell: (order) => (
      <>
        <span className="font-semibold">
          {order.status === 'pending'
            ? isUnfinished(order, new Date())
              ? copy.notCharged(formatMxn(order.listPriceMxn))
              : copy.toCharge(formatMxn(order.listPriceMxn))
            : formatMxn(order.chargedMxn)}
        </span>
        {order.creditsAppliedMxn > 0 ? (
          <span className="block text-xs text-fg-muted">
            {copy.listPrice(formatMxn(order.listPriceMxn))}.{' '}
            {copy.credits(formatMxn(order.creditsAppliedMxn))}
          </span>
        ) : null}
      </>
    ),
  },
  { id: 'method', header: copy.colMethod, cell: (order) => methodText(order.method) },
  {
    id: 'status',
    header: copy.colStatus,
    cell: (order) => (
      <span className="flex flex-wrap gap-1">
        {isUnfinished(order, new Date()) ? (
          <Badge>{copy.unfinished}</Badge>
        ) : (
          <Badge variant={STATUS_VARIANT[order.status]}>{copy.statuses[order.status]}</Badge>
        )}
        {order.incidentCount > 0 ? (
          <Badge variant="warning">{copy.incidents(order.incidentCount)}</Badge>
        ) : null}
      </span>
    ),
  },
];

/** La compra de un aviso, sola, con la salida para ver todas */
function OneOrder({
  orderId,
  load,
  onShowAll,
}: {
  orderId: string;
  load: SalesInsightsApi['order'];
  onShowAll: () => void;
}) {
  const order = useCourseAdminLoad(() => load(orderId), orderId);
  const box = useRef<HTMLDivElement>(null);
  // Se llega desde un aviso, y la lista de compras queda abajo en el panel
  useEffect(() => {
    box.current?.focus();
  }, []);
  return (
    <div ref={box} tabIndex={-1} className="outline-none">
      <Panel title={copy.oneTitle}>
        {order.state.status === 'loading' ? <LoadingState /> : null}
        {order.state.status === 'failed' ? (
          <FailureNotice failure={order.state.failure} onRetry={order.reload} />
        ) : null}
        {order.state.status === 'ready' && order.state.value === null ? (
          <p className="text-sm text-fg-muted">{copy.oneMissing}</p>
        ) : null}
        {order.state.status === 'ready' && order.state.value !== null ? (
          <ResultTable
            caption={copy.oneTitle}
            rows={[order.state.value]}
            rowKey={(row) => row.id}
            columns={COLUMNS}
          />
        ) : null}
        <Button variant="secondary" size="sm" className="self-start" onClick={onShowAll}>
          {copy.showAll}
        </Button>
      </Panel>
    </div>
  );
}

const orderFromBase: SalesInsightsApi['order'] = (id) => salesInsightsApi.order(id);

export function OrdersSection({
  api = courseAdminApi,
  orderId,
  loadOrder = orderFromBase,
}: {
  api?: CourseAdminApi;
  /** La compra a la que lleva un aviso. Sin ella salen todas */
  orderId?: string | undefined;
  loadOrder?: SalesInsightsApi['order'];
}) {
  const [showAll, setShowAll] = useState(orderId === undefined);
  return showAll || orderId === undefined ? (
    <AllOrders api={api} />
  ) : (
    <OneOrder
      orderId={orderId}
      load={loadOrder}
      onShowAll={() => {
        setShowAll(true);
      }}
    />
  );
}

function AllOrders({ api }: { api: CourseAdminApi }) {
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [page, setPage] = useState(0);
  const orders = useCourseAdminLoad(
    () => api.listOrders({ status: status === '' ? null : status, page }),
    `${status}-${String(page)}`,
  );

  return (
    <Panel title={copy.title}>
      <SelectField
        className="max-w-xs"
        label={copy.filterLabel}
        value={status}
        options={[
          { value: '', label: copy.filterAll },
          ...ORDER_STATUSES.map((value) => ({ value, label: copy.statuses[value] })),
        ]}
        onChange={(event) => {
          setStatus(event.target.value as OrderStatus | '');
          setPage(0);
        }}
      />
      {orders.state.status === 'loading' ? <LoadingState /> : null}
      {orders.state.status === 'failed' ? (
        <FailureNotice failure={orders.state.failure} onRetry={orders.reload} />
      ) : null}
      {orders.state.status === 'ready' && orders.state.value.rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{status === '' ? copy.emptyAll : copy.empty}</p>
      ) : null}
      {orders.state.status === 'ready' && orders.state.value.rows.length > 0 ? (
        <>
          <ResultTable
            caption={copy.title}
            rows={orders.state.value.rows}
            rowKey={(order) => order.id}
            columns={COLUMNS}
          />
          <Pager
            page={page}
            total={orders.state.value.total}
            pageSize={COURSE_ADMIN_PAGE_SIZE}
            onPage={setPage}
          />
        </>
      ) : null}
    </Panel>
  );
}

/** Lo que alguna vez no cuadró con una compra. Solo sale si hay algo, o si no se pudo saber */
export function PaymentLog({ api = courseAdminApi }: { api?: CourseAdminApi }) {
  const [page, setPage] = useState(0);
  const incidents = useCourseAdminLoad(() => api.listIncidents(page), String(page));
  const [total, setTotal] = useState(0);
  if (incidents.state.status === 'ready' && incidents.state.value.total !== total) {
    setTotal(incidents.state.value.total);
  }
  if (incidents.state.status === 'failed') {
    return <FailureNotice failure={incidents.state.failure} onRetry={incidents.reload} />;
  }
  if (total === 0) return null;
  return (
    <Disclosure title={copy.incidentsTitle} summary={copy.incidents(total)}>
      {incidents.state.status === 'loading' ? (
        <LoadingState />
      ) : (
        <ul aria-label={copy.incidentsTitle} className="flex flex-col gap-2">
          {incidents.state.value.rows.map((incident) => (
            <li
              key={incident.id}
              className="flex flex-col gap-1 rounded-md border border-line p-3 text-sm"
            >
              <span className="font-semibold">
                {copy.incidentKinds[incident.kind] ?? incident.kind}
              </span>
              <span className="text-fg-muted">
                {showDate(incident.createdAt)}. {incident.alias ?? '—'}.{' '}
                {copy.incidentOrder(orderStatusText(incident.orderStatus))}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} total={total} pageSize={COURSE_ADMIN_PAGE_SIZE} onPage={setPage} />
    </Disclosure>
  );
}
