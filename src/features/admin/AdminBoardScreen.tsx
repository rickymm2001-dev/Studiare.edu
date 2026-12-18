// Administración, una sola pantalla, como la lámina 2 de Ricardo. Arriba lo que espera a alguien, la gráfica de ventas, las
// ventas por instructor y los avisos. Abajo los paneles, cerrados, que se abren en su lugar. Avisos y Configuración salen
// de la derecha. La base vuelve a pedir el rol y el dispositivo activo en cada función
import {
  Activity,
  BadgePercent,
  Bell,
  BookOpen,
  CalendarClock,
  DollarSign,
  GraduationCap,
  HandCoins,
  MessageCircle,
  MessageSquareText,
  Newspaper,
  ScrollText,
  SlidersHorizontal,
  ToggleRight,
  Users,
} from 'lucide-react';
import { lazy, useCallback, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { RoleGuard } from '@/app/layout/RoleGuard';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import { salesInsightsApi } from '@/data/admin/sales/api';
import type { SalesInsightsApi, SalesRange } from '@/data/admin/sales/types';
import { panelFromHash } from '@/features/shared/panels/boardState';
import { PanelBoard, type BoardPanel } from '@/features/shared/panels/PanelBoard';
import { QUIET_STATE } from '@/features/shared/panels/boardState';
import {
  RecountContext,
  usePanelStatus,
  type PanelStatus,
  type StatusReaders,
} from '@/features/shared/panels/panelStatus';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Button } from '@/ui/components/button';
import { SideDrawer } from '@/ui/components/side-drawer';
import { adminStatus } from './adminStatus';
import { loadAttention, NO_ATTENTION, useAttention, type Attention } from './attention';
import { BoardCard } from './board/BoardCard';
import { InstructorSalesCard } from './board/InstructorSalesCard';
import { SalesChartCard } from './board/SalesChartCard';
import { SettingsDrawer } from './board/SettingsDrawer';
import { CourseAlertsAdminScreen } from './CourseAlertsAdminScreen';

const text = boardsText.admin;
const boardText = adminBoardText;
const ids = panelsNav.adminPanels;
const drawers = panelsNav.adminDrawers;
const alertKinds = panelsLaneText.courseAdmin.alerts.kinds;

const CoursesPanel = lazy(async () => ({ default: (await import('./CoursesPanel')).CoursesPanel }));
const PeoplePanel = lazy(async () => ({
  default: (await import('./people/PeoplePanel')).PeoplePanel,
}));
const SalesPanel = lazy(async () => ({ default: (await import('./SalesPanel')).SalesPanel }));
const CouponsAdminScreen = lazy(async () => ({
  default: (await import('./CouponsAdminScreen')).CouponsAdminScreen,
}));
const CommissionsAdminScreen = lazy(async () => ({
  default: (await import('./CommissionsAdminScreen')).CommissionsAdminScreen,
}));
const WaitlistAdminScreen = lazy(async () => ({
  default: (await import('./WaitlistAdminScreen')).WaitlistAdminScreen,
}));
const ReviewsAdminScreen = lazy(async () => ({
  default: (await import('./ReviewsAdminScreen')).ReviewsAdminScreen,
}));
const AlumniReviewsAdmin = lazy(async () => ({
  default: (await import('@/features/alumniReviews/AlumniReviewsAdmin')).AlumniReviewsAdmin,
}));
const AdminSupportPanel = lazy(async () => ({
  default: (await import('@/features/support/StaffPanels')).AdminSupportPanel,
}));
const BlogAdminScreen = lazy(async () => ({
  default: (await import('@/features/blog/BlogAdminScreen')).BlogAdminScreen,
}));
const SitePanel = lazy(async () => ({ default: (await import('./SitePanel')).SitePanel }));
const SettingsPanel = lazy(async () => ({
  default: (await import('./settings/SettingsPanel')).SettingsPanel,
}));
const ActionLogPanel = lazy(async () => ({
  default: (await import('./log/ActionLogPanel')).ActionLogPanel,
}));

// Del que más se usa al que menos. Lo que está apagado con su bandera no sale
const PANELS: readonly (BoardPanel & { flag?: FeatureFlag })[] = [
  { id: ids.courses, ...text.panels.courses, icon: BookOpen, Content: CoursesPanel },
  { id: ids.people, ...text.panels.people, icon: Users, Content: PeoplePanel },
  { id: ids.sales, ...text.panels.sales, icon: DollarSign, Content: SalesPanel },
  {
    id: ids.coupons,
    ...text.panels.coupons,
    icon: BadgePercent,
    Content: CouponsAdminScreen,
    flag: 'courseCart',
  },
  {
    id: ids.commissions,
    ...text.panels.commissions,
    icon: HandCoins,
    Content: CommissionsAdminScreen,
  },
  { id: ids.waitlist, ...text.panels.waitlist, icon: CalendarClock, Content: WaitlistAdminScreen },
  {
    id: ids.reviews,
    ...text.panels.reviews,
    icon: MessageSquareText,
    Content: ReviewsAdminScreen,
    flag: 'courseReviews',
  },
  {
    id: ids.alumni,
    ...text.panels.alumni,
    icon: GraduationCap,
    Content: AlumniReviewsAdmin,
    flag: 'alumniReviews',
  },
  {
    id: ids.support,
    ...text.panels.support,
    icon: MessageCircle,
    Content: AdminSupportPanel,
    flag: 'courseSupport',
  },
  { id: ids.blog, ...text.panels.blog, icon: Newspaper, Content: BlogAdminScreen, flag: 'blog' },
  { id: ids.site, ...text.panels.site, icon: Activity, Content: SitePanel },
  // Operar sin SQL. Las funciones y las reglas, y la bitácora de lo que cada quien cambió
  {
    id: ids.features,
    ...adminSettingsText.panels.settings,
    icon: ToggleRight,
    Content: SettingsPanel,
  },
  { id: ids.log, ...adminSettingsText.panels.log, icon: ScrollText, Content: ActionLogPanel },
];
const PANEL_IDS = PANELS.map((panel) => panel.id);

/** Cuántos avisos caben en la tarjeta. Los demás están en la pestaña */
const ALERTS_ON_CARD = 2;

export function AdminBoardScreen({
  load = loadAttention,
  status = adminStatus,
  sales = salesInsightsApi,
}: {
  load?: () => Promise<Attention>;
  status?: StatusReaders;
  sales?: SalesInsightsApi;
}) {
  return (
    <RoleGuard allow={['admin', 'owner']} area="admin">
      <AdminBoard load={load} status={status} sales={sales} />
    </RoleGuard>
  );
}

/** Cuánto espera en un panel. Si algo no se pudo revisar no dice que no hay nada */
function waiting(
  attention: Attention | null,
  n: number,
  some: (n: number) => string,
  none: string,
): PanelStatus | null {
  if (attention === null) return null;
  if (n > 0) return { status: some(n), alert: true };
  return attention.incomplete ? null : { status: none };
}

/** Qué cajón está abierto. Manda la dirección, así un enlace lo abre. Al cerrarlo la dirección vuelve a su panel */
function useDrawer() {
  const { hash, search } = useLocation();
  const navigate = useNavigate();
  const wanted = hash.replace(/^#/, '');
  const open = wanted === drawers.alerts || wanted === drawers.settings ? wanted : null;
  const [panelHash, setPanelHash] = useState('');
  // El panel que estaba abierto antes del cajón, para dejarlo como estaba
  if (open === null && hash !== panelHash && panelFromHash(hash, PANEL_IDS) !== undefined) {
    setPanelHash(hash);
  }
  return {
    open,
    show: (id: string) => {
      void navigate({ hash: id, search });
    },
    close: () => {
      void navigate({ hash: panelHash, search }, { replace: true, state: QUIET_STATE });
    },
  };
}

function AdminBoard({
  load,
  status,
  sales,
}: {
  load: () => Promise<Attention>;
  status: StatusReaders;
  sales: SalesInsightsApi;
}) {
  const { attention, recount: recountAttention } = useAttention(load);
  const { lines, recount: recountStatus } = usePanelStatus(status);
  const [version, setVersion] = useState(0);
  const recount = useCallback(() => {
    recountAttention();
    recountStatus();
    setVersion((value) => value + 1);
  }, [recountAttention, recountStatus]);
  const [range, setRange] = useState<SalesRange>('MAX');
  const drawer = useDrawer();
  const { refunds, charges, invoices, alerts, approvals, profiles } = attention ?? NO_ATTENTION;
  const courses = lines[ids.courses];
  const people = lines[ids.people];
  const all: Readonly<Record<string, PanelStatus | null>> = {
    ...lines,
    // Lo que espera un sí va antes que los precios que faltan
    ...(approvals > 0
      ? {
          [ids.courses]: {
            status: [text.approvals(approvals), courses?.alert ? courses.status : null]
              .filter(Boolean)
              .join(' • '),
            alert: true,
          },
        }
      : {}),
    ...(profiles > 0
      ? {
          [ids.people]: {
            status: [text.profiles(profiles), people?.status].filter(Boolean).join(' • '),
            alert: true,
          },
        }
      : {}),
    [ids.sales]: waiting(
      attention,
      refunds + charges + invoices,
      text.status.toSolve,
      text.status.nothingToSolve,
    ),
  };
  const panels = PANELS.filter(
    (panel) => panel.flag === undefined || isFeatureEnabled(panel.flag),
  ).map((panel) => ({ ...panel, ...all[panel.id] }));
  const alertsLine =
    attention === null
      ? null
      : alerts > 0
        ? boardText.alerts.toReview(alerts)
        : attention.incomplete
          ? null
          : boardText.alerts.none;
  return (
    <RecountContext value={recount}>
      <div className="flex flex-col">
        <ScreenHeader
          title={text.title}
          actions={
            <Button
              variant="secondary"
              onClick={() => {
                drawer.show(drawers.settings);
              }}
            >
              <SlidersHorizontal aria-hidden />
              {boardText.settings.open}
            </Button>
          }
        />
        <AttentionLine attention={attention} onRetry={recount} />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,638fr)_minmax(0,556fr)]">
        <SalesChartCard range={range} onRange={setRange} load={(wanted) => sales.series(wanted)} />
        <div className="flex min-w-0 flex-col gap-5">
          <InstructorSalesCard
            range={range}
            pending={approvals}
            load={(wanted) => sales.byInstructor(wanted)}
            loadSplit={(wanted) => sales.royaltySplit(wanted)}
          />
          <BoardCard
            id="tablero-avisos"
            title={boardText.alerts.title}
            icon={<Bell strokeWidth={2} />}
            line={alertsLine}
            lineTone={alerts > 0 ? 'warning' : 'muted'}
            className="flex-1"
            actions={
              <Button
                size="sm"
                className="bg-primary-ink text-surface hover:bg-primary hover:text-primary-fg"
                onClick={() => {
                  drawer.show(drawers.alerts);
                }}
              >
                {boardText.alerts.openTab}
              </Button>
            }
          >
            <div className="-mx-4 mt-4 border-t border-line px-4 pt-4 sm:-mx-5 sm:px-5">
              <CourseAlertsAdminScreen limit={ALERTS_ON_CARD} version={version} />
            </div>
          </BoardCard>
        </div>
      </div>
      <PanelBoard label={text.panelsLabel} panels={panels} />
      <SideDrawer
        open={drawer.open === drawers.alerts}
        onClose={drawer.close}
        title={boardText.alerts.title}
        hint={alertsLine}
        icon={Bell}
        closeLabel={boardText.alerts.close}
      >
        <CourseAlertsAdminScreen version={version} />
      </SideDrawer>
      <SettingsDrawer
        open={drawer.open === drawers.settings}
        onClose={drawer.close}
        sales={sales}
      />
    </RecountContext>
  );
}

/** Una línea con lo que espera a alguien. Cada cosa abre su panel */
function AttentionLine({
  attention,
  onRetry,
}: {
  attention: Attention | null;
  onRetry: () => void;
}) {
  const { adminSales, adminAlerts, adminCourses, adminPeople, adminSettings } = panelsNav.paths;
  const items = attention
    ? [
        { n: attention.approvals, label: text.approvals, to: adminCourses },
        { n: attention.profiles, label: text.profiles, to: adminPeople },
        { n: attention.refunds, label: text.refunds, to: adminSales },
        { n: attention.charges, label: text.charges, to: adminSales },
        { n: attention.invoices, label: text.invoices, to: adminSales },
        { n: attention.emails, label: text.emails, to: adminSettings },
        {
          n: attention.alerts,
          // Con uno solo dice cuál es, para saber si corre prisa sin abrirlo
          label: (n: number) => alertKinds[attention.alertKind ?? ''] ?? text.alerts(n),
          to: adminAlerts,
        },
      ].filter((item) => item.n > 0)
    : [];
  return (
    <div
      role="status"
      className="flex min-h-touch flex-wrap items-center gap-x-4 gap-y-1 text-fg-muted"
    >
      {attention === null ? null : items.length === 0 ? (
        attention.incomplete ? null : (
          text.nothing
        )
      ) : (
        <>
          <span className="font-semibold text-fg">{text.attentionLabel}</span>
          {items.map((item) => (
            <Link
              key={item.label(item.n)}
              to={item.to}
              className="inline-flex min-h-touch items-center font-semibold text-primary-ink underline underline-offset-4"
            >
              {item.label(item.n)}
            </Link>
          ))}
        </>
      )}
      {attention?.incomplete ? (
        <>
          <span>{text.incomplete}</span>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            {text.checkAgain}
          </Button>
        </>
      ) : null}
    </div>
  );
}
