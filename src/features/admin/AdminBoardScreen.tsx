// Administración, una sola pantalla. Arriba lo que espera a alguien y abajo los paneles, cerrados, que se abren en su
// lugar. Reúne lo que antes eran trece pestañas, Personas, Usuarios, Pagos y Configuración. La base vuelve a pedir el rol
// y el dispositivo activo en cada función
import {
  BadgePercent,
  Bell,
  BookOpen,
  CalendarClock,
  HandCoins,
  IdCard,
  MessageSquareText,
  Newspaper,
  Receipt,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { lazy, useCallback } from 'react';
import { Link } from 'react-router';
import { RoleGuard } from '@/app/layout/RoleGuard';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import { PanelBoard, type BoardPanel } from '@/features/shared/panels/PanelBoard';
import {
  RecountContext,
  usePanelStatus,
  type PanelStatus,
  type StatusReaders,
} from '@/features/shared/panels/panelStatus';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Button } from '@/ui/components/button';
import { adminStatus } from './adminStatus';
import { loadAttention, NO_ATTENTION, useAttention, type Attention } from './attention';

const text = boardsText.admin;
const ids = panelsNav.adminPanels;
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
const InstructorProfilesAdminScreen = lazy(async () => ({
  default: (await import('./InstructorProfilesAdminScreen')).InstructorProfilesAdminScreen,
}));
const BlogAdminScreen = lazy(async () => ({
  default: (await import('@/features/blog/BlogAdminScreen')).BlogAdminScreen,
}));
const CourseAlertsAdminScreen = lazy(async () => ({
  default: (await import('./CourseAlertsAdminScreen')).CourseAlertsAdminScreen,
}));
const SettingsPanel = lazy(async () => ({
  default: (await import('./SettingsPanel')).SettingsPanel,
}));

// Del que más se usa al que menos. Lo que está apagado con su bandera no sale
const PANELS: readonly (BoardPanel & { flag?: FeatureFlag })[] = [
  { id: ids.courses, ...text.panels.courses, icon: BookOpen, Content: CoursesPanel },
  { id: ids.people, ...text.panels.people, icon: Users, Content: PeoplePanel },
  { id: ids.sales, ...text.panels.sales, icon: Receipt, Content: SalesPanel },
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
    id: ids.profiles,
    ...text.panels.profiles,
    icon: IdCard,
    Content: InstructorProfilesAdminScreen,
    flag: 'instructorProfiles',
  },
  { id: ids.blog, ...text.panels.blog, icon: Newspaper, Content: BlogAdminScreen, flag: 'blog' },
  { id: ids.alerts, ...text.panels.alerts, icon: Bell, Content: CourseAlertsAdminScreen },
  { id: ids.settings, ...text.panels.settings, icon: SlidersHorizontal, Content: SettingsPanel },
];

export function AdminBoardScreen({
  load = loadAttention,
  status = adminStatus,
}: {
  load?: () => Promise<Attention>;
  status?: StatusReaders;
}) {
  return (
    <RoleGuard allow={['admin', 'owner']} area="admin">
      <AdminBoard load={load} status={status} />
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

function AdminBoard({ load, status }: { load: () => Promise<Attention>; status: StatusReaders }) {
  const { attention, recount: recountAttention } = useAttention(load);
  const { lines, recount: recountStatus } = usePanelStatus(status);
  const recount = useCallback(() => {
    recountAttention();
    recountStatus();
  }, [recountAttention, recountStatus]);
  const { refunds, charges, invoices, alerts } = attention ?? NO_ATTENTION;
  const all: Readonly<Record<string, PanelStatus | null>> = {
    ...lines,
    [ids.sales]: waiting(
      attention,
      refunds + charges + invoices,
      text.status.toSolve,
      text.status.nothingToSolve,
    ),
    [ids.alerts]: waiting(attention, alerts, text.status.toCheck, text.status.nothingToCheck),
  };
  const panels = PANELS.filter(
    (panel) => panel.flag === undefined || isFeatureEnabled(panel.flag),
  ).map((panel) => ({ ...panel, ...all[panel.id] }));
  return (
    <>
      <ScreenHeader title={text.title} />
      <AttentionLine attention={attention} onRetry={recount} />
      <RecountContext value={recount}>
        <PanelBoard label={text.panelsLabel} panels={panels} />
      </RecountContext>
    </>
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
  const { adminSales, adminAlerts } = panelsNav.paths;
  const items = attention
    ? [
        { n: attention.refunds, label: text.refunds, to: adminSales },
        { n: attention.charges, label: text.charges, to: adminSales },
        { n: attention.invoices, label: text.invoices, to: adminSales },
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
