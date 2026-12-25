// Administración. Arma el menú de la izquierda con sus grupos y lo que espera en cada apartado, y le da a Inicio lo que ya
// contó. El marco (PanelFrame) pinta el menú y el apartado de la dirección, y deja puestos los ya abiertos para no perder
// lo que se escribía. La base vuelve a pedir el rol y el dispositivo activo en cada función
import {
  Activity,
  BadgePercent,
  Bell,
  BookOpen,
  CalendarClock,
  DollarSign,
  GraduationCap,
  HandCoins,
  House,
  MessageCircle,
  MessageSquareText,
  Newspaper,
  ScrollText,
  SlidersHorizontal,
  ToggleRight,
  Users,
} from 'lucide-react';
import { lazy, useCallback, useMemo, useState } from 'react';
import { RoleGuard } from '@/app/layout/RoleGuard';
import { salesInsightsApi } from '@/data/admin/sales/api';
import type { SalesInsightsApi } from '@/data/admin/sales/types';
import { PanelFrame } from '@/features/shared/panels/PanelFrame';
import {
  HOME_SECTION,
  visibleGroups,
  type PanelGroup,
} from '@/features/shared/panels/panelSections';
import {
  RecountContext,
  usePanelStatus,
  type PanelStatus,
  type StatusReaders,
} from '@/features/shared/panels/panelStatus';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { boardsText } from '@/i18n/lanes/boards';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { useCardNesting } from '@/ui/components/cardNesting';
import { adminStatus } from './adminStatus';
import { loadAttention, NO_ATTENTION, useAttention, type Attention } from './attention';
import { CourseAlertsAdminScreen } from './CourseAlertsAdminScreen';
import { AdminHomeSection } from './home/AdminHomeSection';
import { AdminHomeContext, useAdminHome, type AdminHome } from './home/homeContext';
import { adminHomeReaders, type AdminHomeReaders } from './home/homeData';

const text = boardsText.admin;
const { alerts: alertsText, settings: settingsText } = adminBoardText;
const ids = panelsNav.adminPanels;
const extra = panelsNav.adminDrawers;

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

const SettingsScreen = lazy(async () => ({
  default: (await import('./board/SettingsScreen')).SettingsScreen,
}));

/** Avisos completo. Se vuelve a leer al entrar y cuando algo se resolvió en otro apartado */
function AlertsSection() {
  const { version } = useAdminHome();
  const visit = useCardNesting()?.visit ?? 0;
  return <CourseAlertsAdminScreen version={visit + version} />;
}

// Por tema, y en cada grupo del que más se usa al que menos. Lo que está apagado con su bandera no sale
const GROUPS: readonly PanelGroup[] = [
  {
    title: null,
    sections: [
      {
        id: HOME_SECTION,
        title: panelFrameText.home,
        heading: text.title,
        icon: House,
        bare: true,
        Content: AdminHomeSection,
      },
    ],
  },
  {
    title: text.groups.sell,
    sections: [
      { id: ids.courses, ...text.panels.courses, icon: BookOpen, Content: CoursesPanel },
      { id: ids.sales, ...text.panels.sales, icon: DollarSign, Content: SalesPanel },
      {
        id: ids.coupons,
        ...text.panels.coupons,
        icon: BadgePercent,
        Content: CouponsAdminScreen,
        flag: 'courseCart',
      },
      {
        id: ids.waitlist,
        ...text.panels.waitlist,
        icon: CalendarClock,
        Content: WaitlistAdminScreen,
      },
    ],
  },
  {
    title: text.groups.people,
    sections: [
      { id: ids.people, ...text.panels.people, icon: Users, Content: PeoplePanel },
      {
        id: ids.commissions,
        ...text.panels.commissions,
        icon: HandCoins,
        Content: CommissionsAdminScreen,
      },
      {
        id: ids.support,
        ...text.panels.support,
        icon: MessageCircle,
        Content: AdminSupportPanel,
        flag: 'courseSupport',
      },
    ],
  },
  {
    title: text.groups.reach,
    sections: [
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
        id: ids.blog,
        ...text.panels.blog,
        icon: Newspaper,
        Content: BlogAdminScreen,
        flag: 'blog',
      },
    ],
  },
  {
    title: text.groups.platform,
    sections: [
      {
        id: extra.alerts,
        title: alertsText.title,
        hint: alertsText.hint,
        icon: Bell,
        Content: AlertsSection,
      },
      { id: ids.site, ...text.panels.site, icon: Activity, Content: SitePanel },
      // Operar sin SQL. Las funciones y las reglas, y la bitácora de lo que cada quien cambió
      {
        id: ids.features,
        ...adminSettingsText.panels.settings,
        icon: ToggleRight,
        Content: SettingsPanel,
      },
      { id: ids.log, ...adminSettingsText.panels.log, icon: ScrollText, Content: ActionLogPanel },
      {
        id: extra.settings,
        title: settingsText.title,
        hint: settingsText.hint,
        icon: SlidersHorizontal,
        Content: SettingsScreen,
      },
    ],
  },
];

export function AdminBoardScreen({
  load = loadAttention,
  status = adminStatus,
  sales = salesInsightsApi,
  readers = adminHomeReaders,
}: {
  load?: () => Promise<Attention>;
  status?: StatusReaders;
  sales?: SalesInsightsApi;
  readers?: AdminHomeReaders;
}) {
  return (
    <RoleGuard allow={['admin', 'owner']} area="admin">
      <AdminBoard load={load} status={status} sales={sales} readers={readers} />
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

function AdminBoard({
  load,
  status,
  sales,
  readers,
}: {
  load: () => Promise<Attention>;
  status: StatusReaders;
  sales: SalesInsightsApi;
  readers: AdminHomeReaders;
}) {
  const { attention, recount: recountAttention } = useAttention(load);
  const { lines, recount: recountStatus } = usePanelStatus(status);
  const [version, setVersion] = useState(0);
  const recount = useCallback(() => {
    recountAttention();
    recountStatus();
    setVersion((value) => value + 1);
  }, [recountAttention, recountStatus]);
  const sections = useMemo(
    () =>
      visibleGroups(GROUPS)
        .flatMap((group) => group.sections)
        .filter((section) => section.id !== HOME_SECTION),
    [],
  );
  const { refunds, charges, invoices, emails, alerts, approvals, profiles } =
    attention ?? NO_ATTENTION;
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
    [extra.alerts]: waiting(attention, alerts, alertsText.toReview, alertsText.none),
    ...(emails > 0 ? { [extra.settings]: { status: text.emails(emails), alert: true } } : {}),
  };
  const home: AdminHome = {
    attention,
    lines: all,
    version,
    recount,
    sections,
    sales,
    readers,
  };
  return (
    <RecountContext value={recount}>
      <AdminHomeContext value={home}>
        <PanelFrame
          base={panelsNav.paths.admin}
          label={text.panelsLabel}
          name={text.panelsName}
          groups={GROUPS}
          lines={all}
          pending={{
            [ids.courses]: approvals,
            [ids.people]: profiles,
            [ids.sales]: refunds + charges + invoices,
            [extra.alerts]: alerts,
            [extra.settings]: emails,
          }}
          keepVisited
        />
      </AdminHomeContext>
    </RecountContext>
  );
}
