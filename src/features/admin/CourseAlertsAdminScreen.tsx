// Avisos (D2), un panel de Administración. Los avisos del servidor para el admin, como cuentas que cambian de dispositivo demasiado, con
// marcar como atendido. Quien lo atiende y cuándo queda en el aviso mismo y en la bitácora del panel
import { useState } from 'react';
import { Link } from 'react-router';
import { commissionsApi, type CommissionsApi } from '@/data/admin/commissions/api';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { COURSE_ADMIN_PAGE_SIZE } from '@/data/admin/courses/courseAdminApi';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Button } from '@/ui/components/button';
import { CheckboxField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, FailureNotice, Pager, Panel } from './CourseAdminShared';
import {
  failureOf,
  failureText,
  text,
  useActionNote,
  useCourseAdminLoad,
} from './courseAdminState';
import { showDate } from './courseAdminDates';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { REFUND_ALERT_KINDS } from './courseAlertKinds';

const copy = text.alerts;
const refundsPath = panelsNav.paths.adminSales;

/** El id de la orden que trae el detalle de un aviso de comisión, si es un uuid */
function orderIdOf(detail: Record<string, unknown>): string | null {
  const value = detail.order_id;
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
    ? value
    : null;
}

export function CourseAlertsAdminScreen({
  api = courseAdminApi,
  commissions = commissionsApi,
}: {
  api?: CourseAdminApi;
  commissions?: CommissionsApi;
}) {
  const [includeResolved, setIncludeResolved] = useState(false);
  const [page, setPage] = useState(0);
  const alerts = useCourseAdminLoad(
    () => api.listAlerts({ includeResolved, page }),
    `${String(includeResolved)}-${String(page)}`,
  );
  const [busyId, setBusyId] = useState<number | null>(null);
  const { note, setNote } = useActionNote();
  const recount = useRecount();

  const attend = async (id: number) => {
    setBusyId(id);
    const result = await api.attendAlert(id);
    setBusyId(null);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    setNote({ kind: 'ok', text: result.value ? copy.attended : copy.alreadyAttended });
    alerts.reload();
    recount();
  };

  const retry = async (id: number, orderId: string) => {
    setBusyId(id);
    const result = await commissions.retryCommission(orderId);
    setBusyId(null);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    setNote({ kind: 'ok', text: copy.retried(result.value.rowsAdded) });
  };

  return (
    <Panel title={copy.title}>
      <CheckboxField
        label={copy.showResolved}
        checked={includeResolved}
        onChange={(event) => {
          setIncludeResolved(event.target.checked);
          setPage(0);
        }}
      />
      <ActionNote note={note} />
      {alerts.state.status === 'loading' ? <LoadingState /> : null}
      {alerts.state.status === 'failed' ? (
        <FailureNotice failure={alerts.state.failure} onRetry={alerts.reload} />
      ) : null}
      {alerts.state.status === 'ready' && alerts.state.value.rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.empty}</p>
      ) : null}
      {alerts.state.status === 'ready' && alerts.state.value.rows.length > 0 ? (
        <>
          <ul aria-label={copy.title} className="flex flex-col gap-2">
            {alerts.state.value.rows.map((alert) => {
              const known = copy.kinds[alert.kind];
              const label = known ?? copy.unknownKind;
              return (
                <li
                  key={alert.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line p-3"
                >
                  <span className="flex flex-col text-sm">
                    <span className="font-semibold">{label}</span>
                    {known ? null : <span className="text-xs text-fg-muted">{alert.kind}</span>}
                    <span className="text-fg-muted">
                      {showDate(alert.createdAt)}. {alert.alias ?? copy.noStudent}
                      {alert.email ? `, ${alert.email}` : ''}
                    </span>
                    {alert.resolvedAt ? (
                      <span className="text-fg-muted">
                        {copy.attendedOn(showDate(alert.resolvedAt))}
                      </span>
                    ) : null}
                  </span>
                  {alert.resolvedAt ? null : (
                    <span className="flex flex-wrap gap-2">
                      {REFUND_ALERT_KINDS.includes(alert.kind) ? (
                        <Link
                          to={refundsPath}
                          className="inline-flex min-h-touch items-center px-2 text-sm font-semibold text-primary-ink underline underline-offset-2"
                        >
                          {copy.goRefunds}
                        </Link>
                      ) : null}
                      {alert.kind === 'commission_failed' && orderIdOf(alert.detail) ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busyId === alert.id}
                          aria-label={copy.retryFor(label)}
                          onClick={() => {
                            const orderId = orderIdOf(alert.detail);
                            if (orderId) void retry(alert.id, orderId);
                          }}
                        >
                          {copy.retry}
                        </Button>
                      ) : null}
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyId === alert.id}
                        aria-label={copy.attendFor(label)}
                        onClick={() => void attend(alert.id)}
                      >
                        {copy.attend}
                      </Button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <Pager
            page={page}
            total={alerts.state.value.total}
            pageSize={COURSE_ADMIN_PAGE_SIZE}
            onPage={setPage}
          />
        </>
      ) : null}
    </Panel>
  );
}
