// Avisos (D2). Los avisos del servidor para el admin, como cuentas que cambian de dispositivo demasiado, con
// marcar como atendido. Quien lo atiende y cuándo queda en el aviso mismo y en la bitácora del panel
import { useState } from 'react';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import { COURSE_ADMIN_PAGE_SIZE } from '@/data/admin/courses/courseAdminApi';
import { Button } from '@/ui/components/button';
import { CheckboxField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, FailureNotice, Pager, Panel } from './CourseAdminShared';
import { failureOf, failureText, text, useActionNote, useCourseAdminLoad } from './courseAdminState';
import { showDate } from './courseAdminDates';

const copy = text.alerts;

export function CourseAlertsAdminScreen({ api = courseAdminApi }: { api?: CourseAdminApi }) {
  const [includeResolved, setIncludeResolved] = useState(false);
  const [page, setPage] = useState(0);
  const alerts = useCourseAdminLoad(
    () => api.listAlerts({ includeResolved, page }),
    `${String(includeResolved)}-${String(page)}`,
  );
  const [busyId, setBusyId] = useState<number | null>(null);
  const { note, setNote } = useActionNote();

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
  };

  return (
    <Panel title={copy.title} description={copy.description}>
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
              const label = copy.kinds[alert.kind] ?? alert.kind;
              return (
                <li
                  key={alert.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line p-3"
                >
                  <span className="flex flex-col text-sm">
                    <span className="font-semibold">{label}</span>
                    <span className="text-fg-muted">
                      {showDate(alert.createdAt)}. {alert.alias ?? copy.noStudent}
                      {alert.email ? `, ${alert.email}` : ''}
                    </span>
                    {alert.resolvedAt ? (
                      <span className="text-fg-muted">{copy.attendedOn(showDate(alert.resolvedAt))}</span>
                    ) : null}
                  </span>
                  {alert.resolvedAt ? null : (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busyId === alert.id}
                      aria-label={copy.attendFor(label)}
                      onClick={() => void attend(alert.id)}
                    >
                      {copy.attend}
                    </Button>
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
