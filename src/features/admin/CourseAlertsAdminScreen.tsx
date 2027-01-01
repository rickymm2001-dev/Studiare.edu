// Por revisar de Administración, con dos pestañas, los avisos del sistema y el aviso para todos. Los avisos del servidor para el admin, como cuentas que cambian de dispositivo demasiado,
// con marcar como atendido y el camino a donde se arregla cada uno. Quien lo atiende y cuándo queda en el aviso mismo y en
// la bitácora. Sale completo en su apartado, y con limit, solo
// la lista de los más recientes.
// El aviso de consumo raro (playback_binge) dice además cuántas clases de qué curso y en cuántas horas. Su detalle trae
// solo el id del curso, y el título sale de la lista de cursos del panel, que se lee solo si hay un aviso de esos.
// En el apartado los avisos se pueden ver por grupo (dinero, cuentas, comisiones), con cuántos hay de cada uno. El servidor
// los entrega por páginas, así que el filtro y sus cuentas son de la página que está a la vista, y lo dice
import { Bell, CircleDollarSign, Percent, UserRound, type LucideIcon } from 'lucide-react';
import { lazy, Suspense, use, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { commissionsApi, type CommissionsApi } from '@/data/admin/commissions/api';
import { courseAdminApi, type CourseAdminApi } from '@/data/admin/courses/api';
import {
  COURSE_ADMIN_PAGE_SIZE,
  type AdminAlert,
  type AdminSubject,
  type CourseAdminResult,
} from '@/data/admin/courses/courseAdminApi';
import type { OpeningToolsApi } from '@/data/admin/openingTools';
import { PanelPlaceContext } from '@/features/shared/panels/panelPlace';
import { SECTION_CARD } from '@/features/shared/panels/panelSections';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { panelsNav, TAB_PARAM } from '@/i18n/lanes/panelsNav';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { CheckboxField } from '@/ui/components/field';
import { FilterChip } from '@/ui/components/filter-chip';
import { Tabs } from '@/ui/components/tabs';
import { LoadingState } from '@/ui/states/states';
import { SUBJECT_TONE_CLASSES, type SubjectTone } from '@/ui/tones';
import { ActionNote, ConfirmPanel, FailureNotice, Pager } from './CourseAdminShared';
import {
  failureOf,
  failureText,
  text,
  useActionNote,
  useCourseAdminLoad,
} from './courseAdminState';
import { showDate } from './courseAdminDates';
import {
  PLAYBACK_BINGE_KIND,
  RETRY_KINDS,
  alertPlace,
  playbackBingeOf,
  type AlertPlace,
} from './courseAlertKinds';
import { targetState, type PanelTarget } from './panelTarget';

const SiteNoticeCard = lazy(async () => ({
  default: (await import('./board/SiteNoticeCard')).SiteNoticeCard,
}));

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

/** Lo que va en ?tab= con el aviso para todos abierto. Los avisos del sistema van sin nada */
const NOTICE_TAB = 'aviso';

const NO_SUBJECTS: CourseAdminResult<AdminSubject[]> = { ok: true, value: [] };

/** Los grupos del filtro. Son los lugares donde se arregla cada aviso, más uno para los que la app no conoce */
type AlertGroup = AlertPlace | 'other';
const GROUPS: readonly AlertGroup[] = ['sales', 'person', 'commissions', 'other'];
const groupOf = (kind: string): AlertGroup => alertPlace(kind) ?? 'other';
/** El icono y el tono pastel de cada grupo, para recorrer la lista de un vistazo. El nombre del grupo va escrito al lado */
const GROUP_MARKS: Record<AlertGroup, { Icon: LucideIcon; tone: SubjectTone }> = {
  sales: { Icon: CircleDollarSign, tone: 1 },
  person: { Icon: UserRound, tone: 5 },
  commissions: { Icon: Percent, tone: 4 },
  other: { Icon: Bell, tone: 6 },
};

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
  notice,
}: {
  api?: CourseAdminApi;
  commissions?: CommissionsApi;
  /** El aviso para todos de la segunda pestaña. Se pasa en pruebas */
  notice?: OpeningToolsApi;
  /** Solo los primeros, con un enlace a los demás, para la tarjeta de Inicio */
  limit?: number;
  /** Cambia cuando algo se atendió en otra parte, para volver a leer */
  version?: number;
}) {
  // La pestaña va en la dirección (?tab=), como en los otros apartados, para recargar, regresar o enlazar al aviso.
  // Escondido el apartado se queda en la que estaba, porque la dirección es de otro
  const place = use(PanelPlaceContext);
  const { search } = useLocation();
  const navigate = useNavigate();
  const wanted = new URLSearchParams(search).get(TAB_PARAM) === NOTICE_TAB ? 'notice' : 'alerts';
  const [tab, setTab] = useState<'alerts' | 'notice'>(wanted);
  if (!place?.hidden && tab !== wanted) setTab(wanted);
  const openTab = (next: 'alerts' | 'notice') => {
    const params = new URLSearchParams(search);
    if (next === 'notice') params.set(TAB_PARAM, NOTICE_TAB);
    else params.delete(TAB_PARAM);
    const query = params.toString();
    void navigate({ search: query === '' ? '' : `?${query}` });
  };
  const [includeResolved, setIncludeResolved] = useState(false);
  const [page, setPage] = useState(0);
  const alerts = useCourseAdminLoad(
    () => api.listAlerts({ includeResolved, page }),
    `${String(includeResolved)}-${String(page)}-${String(version)}`,
  );
  const [busyId, setBusyId] = useState<number | null>(null);
  // El aviso que se pidió marcar como atendido y espera el sí. Atender no se deshace, así que un clic no basta
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  // El grupo que se quiere ver. null son todos
  const [group, setGroup] = useState<AlertGroup | null>(null);
  // Se pidió atender todos los que se ven y espera el sí
  const [confirmingMany, setConfirmingMany] = useState(false);
  const [busyMany, setBusyMany] = useState(false);
  const { note, setNote } = useActionNote();
  const recount = useRecount();

  const attend = async (id: number) => {
    setBusyId(id);
    const result = await api.attendAlert(id);
    setBusyId(null);
    setConfirmingId(null);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    setNote({ kind: 'ok', text: result.value ? copy.attended : copy.alreadyAttended });
    alerts.reload();
    recount();
  };

  // Uno por uno, con la misma función de siempre, para que cada aviso guarde quién lo atendió. Si uno falla se detiene
  const attendMany = async (ids: readonly number[]) => {
    setBusyMany(true);
    let done = 0;
    let failed: string | null = null;
    for (const id of ids) {
      const result = await api.attendAlert(id);
      if (!result.ok) {
        failed = failureText(failureOf(result));
        break;
      }
      done += 1;
    }
    setBusyMany(false);
    setConfirmingMany(false);
    setNote(
      failed === null
        ? { kind: 'ok', text: copy.attendedMany(done) }
        : { kind: 'error', text: done > 0 ? `${copy.attendedMany(done)} ${failed}` : failed },
    );
    if (done > 0) {
      alerts.reload();
      recount();
    }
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
  const pageRows = limit === undefined ? (ready?.rows ?? []) : (ready?.rows ?? []).slice(0, limit);
  const hidden = (ready?.total ?? 0) - pageRows.length;
  const counts = new Map<AlertGroup, number>();
  for (const alert of pageRows) {
    counts.set(groupOf(alert.kind), (counts.get(groupOf(alert.kind)) ?? 0) + 1);
  }
  // El filtro sale solo en su apartado y solo si la página trae avisos de más de un grupo. Si el grupo elegido se quedó
  // sin avisos, por ejemplo al atender el último, se vuelve a ver todo
  const filterable = limit === undefined && counts.size > 1;
  const active = filterable && group !== null && counts.has(group) ? group : null;
  const rows =
    active === null ? pageRows : pageRows.filter((alert) => groupOf(alert.kind) === active);
  // Los abiertos que se ven, si son de un solo tipo, se pueden atender de una vez. Con tipos mezclados no, para no
  // esconder uno importante entre muchos iguales
  const open = rows.filter((alert) => alert.resolvedAt === null);
  const sameKind = new Set(open.map((alert) => alert.kind)).size === 1;
  const many = limit === undefined && sameKind && open.length > 1 ? open.map(({ id }) => id) : [];
  // Los títulos de los cursos, solo si algún aviso de la lista habla de un curso. Si la lectura falla, el aviso dice un curso
  const needsSubjects = rows.some((alert) => alert.kind === PLAYBACK_BINGE_KIND);
  const subjects = useCourseAdminLoad(
    () => (needsSubjects ? api.listSubjects() : Promise.resolve(NO_SUBJECTS)),
    String(needsSubjects),
  );
  const titles = new Map<string, string>(
    subjects.state.status === 'ready'
      ? subjects.state.value.map((subject): [string, string] => [subject.id, subject.title])
      : [],
  );

  const list = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {filterable ? (
          <div role="group" aria-label={copy.groups.label} className="flex flex-wrap gap-2">
            <FilterChip
              pressed={active === null}
              count={pageRows.length}
              onPressedChange={() => {
                setGroup(null);
              }}
            >
              {copy.groups.all}
            </FilterChip>
            {GROUPS.filter((entry) => counts.has(entry)).map((entry) => (
              <FilterChip
                key={entry}
                pressed={active === entry}
                count={counts.get(entry)}
                onPressedChange={(pressed) => {
                  setGroup(pressed ? entry : null);
                }}
              >
                {copy.groups.names[entry]}
              </FilterChip>
            ))}
          </div>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          <CheckboxField
            label={copy.showResolved}
            checked={includeResolved}
            className="items-center text-sm [&_input]:mt-0"
            onChange={(event) => {
              setIncludeResolved(event.target.checked);
              setPage(0);
            }}
          />
          {many.length > 0 && !confirmingMany ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setNote(null);
                setConfirmingMany(true);
              }}
            >
              {copy.attendMany(many.length)}
            </Button>
          ) : null}
        </div>
      </div>
      {filterable && ready && ready.total > pageRows.length ? (
        <p className="m-0 text-xs text-fg-muted">
          {copy.groups.pageNote(pageRows.length, ready.total)}
        </p>
      ) : null}
      <ActionNote note={note} />
      {many.length > 0 && confirmingMany ? (
        <ConfirmPanel
          tone="primary"
          title={copy.attendManyConfirm.title(many.length)}
          body={copy.attendManyConfirm.body}
          confirmLabel={copy.attendManyConfirm.confirm}
          busy={busyMany}
          onConfirm={() => void attendMany(many)}
          onCancel={() => {
            setConfirmingMany(false);
          }}
        />
      ) : null}
      {alerts.state.status === 'loading' ? <LoadingState /> : null}
      {alerts.state.status === 'failed' ? (
        <FailureNotice failure={alerts.state.failure} onRetry={alerts.reload} />
      ) : null}
      {ready && rows.length === 0 ? <p className="text-sm text-fg-muted">{copy.empty}</p> : null}
      {rows.length > 0 ? (
        <ul
          aria-label={copy.title}
          className="m-0 flex list-none flex-col divide-y divide-line border-y border-line p-0"
        >
          {rows.map((alert) => {
            const known = copy.kinds[alert.kind];
            const label = known ?? copy.unknownKind;
            const place = alertPlace(alert.kind);
            const orderId = orderIdOf(alert.detail);
            const binge = playbackBingeOf(alert.kind, alert.detail);
            const kindGroup = groupOf(alert.kind);
            const { Icon, tone } = GROUP_MARKS[kindGroup];
            const who = [alert.alias, alert.email]
              .filter((part) => part !== null && part !== '')
              .join(', ');
            return (
              <li key={alert.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                {/* El icono y el texto no se separan. En el teléfono solo las acciones bajan de renglón */}
                <span className="flex min-w-0 flex-1 basis-72 items-start gap-3">
                  <span
                    aria-hidden
                    className={cn(
                      'grid size-10 shrink-0 place-items-center rounded-md',
                      SUBJECT_TONE_CLASSES[tone].tile,
                    )}
                  >
                    <Icon className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col text-sm">
                    <span className="font-semibold text-fg">{label}</span>
                    {known ? null : <span className="text-xs text-fg-muted">{alert.kind}</span>}
                    {binge ? (
                      <span className="text-fg">
                        {copy.binge(
                          binge.lessonsSeen,
                          binge.lessonsTotal,
                          binge.windowHours,
                          (binge.subjectId ? titles.get(binge.subjectId) : null) ?? null,
                        )}
                      </span>
                    ) : null}
                    <span className="flex flex-wrap gap-x-4 text-fg-muted">
                      <span className="font-semibold">{copy.groups.names[kindGroup]}</span>
                      {who ? <span className="min-w-0 break-all">{who}</span> : null}
                      <span className="tabular-nums">{showDate(alert.createdAt)}</span>
                      {alert.resolvedAt ? (
                        <span>{copy.attendedOn(showDate(alert.resolvedAt))}</span>
                      ) : null}
                    </span>
                  </span>
                </span>
                {alert.resolvedAt ? null : (
                  <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
                    {place ? (
                      <Link
                        to={PATHS[place]}
                        state={targetState(targetOf(alert, place))}
                        className="inline-flex min-h-touch items-center px-2 text-sm font-semibold text-primary-ink underline-offset-4 hover:underline"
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
                      variant="tint"
                      size="sm"
                      disabled={busyId === alert.id || confirmingId === alert.id}
                      aria-label={copy.attendFor(label)}
                      onClick={() => {
                        setNote(null);
                        setConfirmingId(alert.id);
                      }}
                    >
                      {copy.attend}
                    </Button>
                  </span>
                )}
                {confirmingId === alert.id && !alert.resolvedAt ? (
                  <div className="basis-full">
                    <ConfirmPanel
                      tone="primary"
                      title={copy.attendConfirm.title}
                      body={copy.attendConfirm.body(
                        [label, alert.alias ?? alert.email].filter(Boolean).join(', '),
                      )}
                      confirmLabel={copy.attendConfirm.confirm}
                      busy={busyId === alert.id}
                      onConfirm={() => void attend(alert.id)}
                      onCancel={() => {
                        setConfirmingId(null);
                      }}
                    />
                  </div>
                ) : null}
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
  if (limit !== undefined) return list;
  // Si el mapa de paneles deja este apartado sin su marco (bare), cada pestaña pone el suyo, como en Comunidad
  const framed = (panel: ReactNode) =>
    place?.section.bare ? <div className={SECTION_CARD}>{panel}</div> : panel;
  // El total cuenta los abiertos solo mientras no se pidan también los atendidos
  const openTotal = !includeResolved && ready ? ready.total : 0;
  return (
    <Tabs
      label={copy.tabs.label}
      keepVisited
      value={tab}
      onChange={openTab}
      tabs={[
        {
          id: 'alerts',
          label: copy.tabs.alerts,
          ...(openTotal > 0 ? { count: openTotal } : {}),
          panel: framed(list),
        },
        {
          id: 'notice',
          label: copy.tabs.notice,
          panel: framed(
            <Suspense fallback={<LoadingState />}>
              <SiteNoticeCard heading={copy.noticeHeading} {...(notice ? { api: notice } : {})} />
            </Suspense>,
          ),
        },
      ]}
    />
  );
}
