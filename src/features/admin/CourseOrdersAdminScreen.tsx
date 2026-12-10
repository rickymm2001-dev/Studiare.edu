// Compras (D2). Lista de órdenes con su estado, método, monto, fecha y alumno, con filtro por estado, y los
// incidentes de pago (pagos después del cierre, cobros repetidos) para revisarlos. Sin botón de reembolso. Las
// devoluciones son de otro bloque y aquí solo se ve el estado
import { useState } from 'react';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { COURSE_ADMIN_PAGE_SIZE, type AdminOrder } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import { ORDER_STATUSES, type OrderStatus } from '@/data/admin/courses/schemas';
import { Badge } from '@/ui/components/badge';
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

function productText(order: AdminOrder): string {
  const kind = (copy.kinds as Record<string, string>)[order.kind] ?? order.kind;
  return `${kind} ${order.title ?? ''}`.trim();
}

export function CourseOrdersAdminScreen({ api = courseAdminApi }: { api?: CourseAdminApi }) {
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [page, setPage] = useState(0);
  const orders = useCourseAdminLoad(
    () => api.listOrders({ status: status === '' ? null : status, page }),
    `${status}-${String(page)}`,
  );
  const [incidentPage, setIncidentPage] = useState(0);
  const incidents = useCourseAdminLoad(() => api.listIncidents(incidentPage), String(incidentPage));

  return (
    <div className="flex flex-col gap-4">
      <Panel title={copy.title} description={copy.refundNote}>
        <SelectField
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
          <p className="text-sm text-fg-muted">{copy.empty}</p>
        ) : null}
        {orders.state.status === 'ready' && orders.state.value.rows.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">{copy.title}</caption>
                <thead>
                  <tr className="text-left text-fg-muted">
                    <th scope="col" className="py-2 pr-3">{copy.colDate}</th>
                    <th scope="col" className="py-2 pr-3">{copy.colStudent}</th>
                    <th scope="col" className="py-2 pr-3">{copy.colProduct}</th>
                    <th scope="col" className="py-2 pr-3">{copy.colAmount}</th>
                    <th scope="col" className="py-2 pr-3">{copy.colMethod}</th>
                    <th scope="col" className="py-2 pr-3">{copy.colStatus}</th>
                    <th scope="col" className="py-2">{copy.colIncidents}</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.state.value.rows.map((order) => (
                    <tr key={order.id} className="border-t border-line align-top">
                      <td className="py-2 pr-3 whitespace-nowrap">{showDate(order.createdAt)}</td>
                      <td className="py-2 pr-3">
                        <span className="font-semibold">{order.alias ?? '—'}</span>
                        <br />
                        <span className="text-fg-muted">{order.email}</span>
                      </td>
                      <td className="py-2 pr-3">{productText(order)}</td>
                      <td className="py-2 pr-3">
                        <span className="font-semibold">{formatMxn(order.chargedMxn)}</span>
                        {order.creditsAppliedMxn > 0 ? (
                          <span className="block text-xs text-fg-muted">
                            {copy.listPrice(formatMxn(order.listPriceMxn))}.{' '}
                            {copy.credits(formatMxn(order.creditsAppliedMxn))}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3">{methodText(order.method)}</td>
                      <td className="py-2 pr-3">
                        <Badge variant={STATUS_VARIANT[order.status]}>{copy.statuses[order.status]}</Badge>
                      </td>
                      <td className="py-2">{order.incidentCount > 0 ? order.incidentCount : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={page}
              total={orders.state.value.total}
              pageSize={COURSE_ADMIN_PAGE_SIZE}
              onPage={setPage}
            />
          </>
        ) : null}
      </Panel>
      <Panel title={copy.incidentsTitle} description={copy.incidentsHint}>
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
                <li key={incident.id} className="flex flex-col gap-1 rounded-md border border-line p-3 text-sm">
                  <span className="font-semibold">
                    {copy.incidentKinds[incident.kind] ?? incident.kind}
                  </span>
                  <span className="text-fg-muted">
                    {showDate(incident.createdAt)}. {incident.alias ?? '—'}.{' '}
                    {copy.incidentOrder(incident.orderStatus)}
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
      </Panel>
    </div>
  );
}
