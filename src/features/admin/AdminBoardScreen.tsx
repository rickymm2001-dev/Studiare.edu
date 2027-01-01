// Administración. Le pone su pantalla a cada apartado del menú y dice lo que espera en cada apartado, y le da a Inicio lo que ya
// contó. El marco (PanelFrame) pinta el menú y el apartado de la dirección, y deja puestos los ya abiertos para no perder
// lo que se escribía. La base vuelve a pedir el rol y el dispositivo activo en cada función
import { lazy, useCallback, useMemo, useState } from 'react';
import { RoleGuard } from '@/app/layout/RoleGuard';
import { salesInsightsApi } from '@/data/admin/sales/api';
import type { SalesInsightsApi } from '@/data/admin/sales/types';
import { PanelFrame } from '@/features/shared/panels/PanelFrame';
import { ADMIN_PLACES, groupOf } from '@/features/shared/panels/panelMap';
import { HOME_SECTION, visibleGroups } from '@/features/shared/panels/panelSections';
import {
  RecountContext,
  usePanelStatus,
  type PanelStatus,
  type StatusReaders,
} from '@/features/shared/panels/panelStatus';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { useCardNesting } from '@/ui/components/cardNesting';
import { adminStatus } from './adminStatus';
import { loadAttention, NO_ATTENTION, useAttention, type Attention } from './attention';
import { CourseAlertsAdminScreen } from './CourseAlertsAdminScreen';
import { AdminHomeSection } from './home/AdminHomeSection';
import { AdminHomeContext, useAdminHome, type AdminHome } from './home/homeContext';
import { adminHomeReaders, type AdminHomeReaders } from './home/homeData';

const text = boardsText.admin;
const { alerts: alertsText } = adminBoardText;
const ids = panelsNav.adminPanels;
const extra = panelsNav.adminDrawers;

const CoursesSection = lazy(async () => ({
  default: (await import('./courses/CoursesSection')).CoursesSection,
}));
const SalesTabs = lazy(async () => ({ default: (await import('./sales/SalesTabs')).SalesTabs }));
const PeoplePanel = lazy(async () => ({
  default: (await import('./people/PeoplePanel')).PeoplePanel,
}));
const CommunityPanel = lazy(async () => ({
  default: (await import('./community/CommunityPanel')).CommunityPanel,
}));
const BlogAdminScreen = lazy(async () => ({
  default: (await import('@/features/blog/BlogAdminScreen')).BlogAdminScreen,
}));
const AdminSettingsPanel = lazy(async () => ({
  default: (await import('./settings/AdminSettingsPanel')).AdminSettingsPanel,
}));

/** Avisos completo. Se vuelve a leer al entrar y cuando algo se resolvió en otro apartado */
function AlertsSection() {
  const { version } = useAdminHome();
  const visit = useCardNesting()?.visit ?? 0;
  return <CourseAlertsAdminScreen version={visit + version} />;
}

// Los apartados, sus pestañas y sus banderas viven en panelMap.ts. Aquí va la pantalla de cada uno
const GROUPS = groupOf(ADMIN_PLACES, {
  [HOME_SECTION]: AdminHomeSection,
  [ids.courses]: CoursesSection,
  [ids.sales]: SalesTabs,
  [ids.people]: PeoplePanel,
  [ids.community]: CommunityPanel,
  [extra.alerts]: AlertsSection,
  [ids.blog]: BlogAdminScreen,
  [extra.settings]: AdminSettingsPanel,
});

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
