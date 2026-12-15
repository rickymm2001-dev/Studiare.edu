// Las compras, dentro del panel Ventas. Cada una con su alumno, su monto, su método y su estado, con filtro, y aparte el
// historial de avisos de pago, que solo se lee. Lo que pide una decisión sale arriba, en lo que falta por resolver
import { useState } from 'react';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { COURSE_ADMIN_PAGE_SIZE, type AdminOrder } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import { ORDER_STATUSES, type OrderStatus } from '@/data/admin/courses/schemas';
import { Badge } from '@/ui/components/badge';
import { Disclosure } from '@/ui/components/disclosure';
import { ResultTable } from '@/ui/components/result-table';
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

const methodText = (method: string | null): string =>
  method ? ((copy.methods as Record<string, string>)[method] ?? method) : copy.noMethod;

// El estado de la orden de un incidente, en palabras y en minúsculas para que lea «Orden pagada»
const orderStatusText = (status: string | null): string | null =>
  status ? ((copy.statuses as Record<string, string>)[status] ?? status).toLowerCase() : null;

// El tipo va aparte como insignia, para que no salga «Bloque Bloque de prueba A»
const kindText = (order: AdminOrder): string =>
  (copy.kinds as Record<string, string>)[order.kind] ?? order.kind;

export function OrdersSection({ api = courseAdminApi }: { api?: CourseAdminApi }) {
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
            columns={[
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
                        ? copy.toCharge(formatMxn(order.listPriceMxn))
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
                    <Badge variant={STATUS_VARIANT[order.status]}>
                      {copy.statuses[order.status]}
                    </Badge>
                    {order.incidentCount > 0 ? (
                      <Badge variant="warning">{copy.incidents(order.incidentCount)}</Badge>
                    ) : null}
                  </span>
                ),
              },
            ]}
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

/** Todo lo que alguna vez no cuadró con una compra. Se lee al abrirlo */
export function PaymentLog({ api = courseAdminApi }: { api?: CourseAdminApi }) {
  return (
    <Disclosure lazy title={copy.incidentsTitle} summary={copy.incidentsHint}>
      <PaymentLogList api={api} />
    </Disclosure>
  );
}

function PaymentLogList({ api }: { api: CourseAdminApi }) {
  const [incidentPage, setIncidentPage] = useState(0);
  const incidents = useCourseAdminLoad(() => api.listIncidents(incidentPage), String(incidentPage));
  return (
    <>
      {incidents.state.status === 'loading' ? <LoadingState /> : null}
      {incidents.state.status === 'failed' ? (
        <FailureNotice failure={incidents.state.failure} onRetry={incidents.reload} />
      ) : null}
      {incidents.state.status === 'ready' && incidents.state.value.rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.incidentsEmpty}</p>
      ) : null}
      {incidents.state.status === 'ready' && incidents.state.value.rows.length > 0 ? (
        <>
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
          <Pager
            page={incidentPage}
            total={incidents.state.value.total}
            pageSize={COURSE_ADMIN_PAGE_SIZE}
            onPage={setIncidentPage}
          />
        </>
      ) : null}
    </>
  );
}
