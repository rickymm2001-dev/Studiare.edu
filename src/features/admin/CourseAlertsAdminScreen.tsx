// Avisos (D2) de Administración. Los avisos del servidor para el admin, como cuentas que cambian de dispositivo demasiado,
// con marcar como atendido y el camino a donde se arregla cada uno. Quien lo atiende y cuándo queda en el aviso mismo y en
// la bitácora. Sale completo en el cajón de la derecha, y con limit, los más recientes en la tarjeta del tablero
import { useState } from 'react';
import { Link } from 'react-router';
import { commissionsApi, type CommissionsApi } from '@/data/admin/commissions/api';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { COURSE_ADMIN_PAGE_SIZE, type AdminAlert } from '@/data/admin/courses/courseAdminApi';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Button } from '@/ui/components/button';
import { CheckboxField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, FailureNotice, Pager } from './CourseAdminShared';
import {
  failureOf,
  failureText,
  text,
  useActionNote,
  useCourseAdminLoad,
} from './courseAdminState';
import { showDate } from './courseAdminDates';
import { RETRY_KINDS, alertPlace, type AlertPlace } from './courseAlertKinds';
import { targetState, type PanelTarget } from './panelTarget';

const copy = text.alerts;
const board = adminBoardText.alerts;

const PATHS: Record<AlertPlace, string> = {
  sales: panelsNav.paths.adminSales,
  person: panelsNav.paths.adminPeople,
  commissions: panelsNav.paths.adminCommissions,
};

/** El id de la orden que trae el detalle de un aviso, si es un uuid */
function orderIdOf(detail: Record<string, unknown>): string | null {
  const value = detail.order_id;
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
    ? value
    : null;
}

function targetOf(alert: AdminAlert, place: AlertPlace): PanelTarget {
  const orderId = orderIdOf(alert.detail);
  if (place === 'sales') return orderId ? { orderId } : {};
  if (place === 'person' && alert.userId) {
    return { person: { userId: alert.userId, email: alert.email, alias: alert.alias } };
  }
  return {};
}

export function CourseAlertsAdminScreen({
  api = courseAdminApi,
  commissions = commissionsApi,
  limit,
  version = 0,
}: {
  api?: CourseAdminApi;
  commissions?: CommissionsApi;
  /** Solo los primeros, con un enlace a los demás, para la tarjeta del tablero */
  limit?: number;
  /** Cambia cuando algo se atendió en otra parte, para volver a leer */
  version?: number;
}) {
  const [includeResolved, setIncludeResolved] = useState(false);
  const [page, setPage] = useState(0);
  const alerts = useCourseAdminLoad(
    () => api.listAlerts({ includeResolved, page }),
    `${String(includeResolved)}-${String(page)}-${String(version)}`,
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

  const ready = alerts.state.status === 'ready' ? alerts.state.value : null;
  const rows = limit === undefined ? (ready?.rows ?? []) : (ready?.rows ?? []).slice(0, limit);
  const hidden = (ready?.total ?? 0) - rows.length;

  return (
    <div className="flex flex-col gap-3">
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
      {ready && rows.length === 0 ? <p className="text-sm text-fg-muted">{copy.empty}</p> : null}
      {rows.length > 0 ? (
        <ul aria-label={copy.title} className="flex flex-col gap-2">
          {rows.map((alert) => {
            const known = copy.kinds[alert.kind];
            const label = known ?? copy.unknownKind;
            const place = alertPlace(alert.kind);
            const orderId = orderIdOf(alert.detail);
            return (
              <li
                key={alert.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-md border border-line p-3"
              >
                <span className="flex min-w-0 flex-1 basis-52 flex-col text-sm">
                  <span className="font-semibold text-fg">{label}</span>
                  {known ? null : <span className="text-xs text-fg-muted">{alert.kind}</span>}
                  <span className="break-words text-fg-muted">
                    {[showDate(alert.createdAt), alert.alias, alert.email]
                      .filter((part) => part !== null && part !== '')
                      .join(', ')}
                  </span>
                  {alert.resolvedAt ? (
                    <span className="text-fg-muted">
                      {copy.attendedOn(showDate(alert.resolvedAt))}
                    </span>
                  ) : null}
                </span>
                {alert.resolvedAt ? null : (
                  <span className="flex flex-wrap items-center gap-2">
                    {place ? (
                      <Link
                        to={PATHS[place]}
                        state={targetState(targetOf(alert, place))}
                        className="inline-flex min-h-touch items-center px-2 text-sm font-semibold text-primary-ink underline underline-offset-2"
                      >
                        {board.fix[place]}
                      </Link>
                    ) : null}
                    {limit === undefined && RETRY_KINDS.has(alert.kind) && orderId ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyId === alert.id}
                        aria-label={copy.retryFor(label)}
                        onClick={() => void retry(alert.id, orderId)}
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
      ) : null}
      {ready && limit === undefined ? (
        <Pager page={page} total={ready.total} pageSize={COURSE_ADMIN_PAGE_SIZE} onPage={setPage} />
      ) : null}
      {limit !== undefined && hidden > 0 ? (
        <Link
          to={panelsNav.paths.adminAlerts}
          className="inline-flex min-h-touch items-center self-start text-sm font-semibold text-primary-ink underline underline-offset-4"
        >
          {board.more(hidden)}
        </Link>
      ) : null}
    </div>
  );
}
