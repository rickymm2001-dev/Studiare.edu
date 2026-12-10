// Marco del panel de cursos del administrador (D2). Solo admin y dueño, y solo en la construcción de
// pregrado. Reúne las secciones en una barra de enlaces y cada una se carga aparte. La revisión de verdad
// la hace la base en cada función, esta guarda solo evita mostrar un panel que no va a responder.
// Devoluciones (B2) es una pantalla aparte con su propia guarda, y aquí solo se enlaza
import { NavLink, Navigate, Outlet } from 'react-router';
import { RoleGuard } from '@/app/layout/RoleGuard';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { cn } from '@/ui/cn';

const { paths, courseAdmin: copy } = panelsLaneText;

const TABS: readonly { to: string; label: string; flag?: FeatureFlag }[] = [
  { to: paths.courseAdminAccess, label: copy.tabs.access },
  { to: paths.courseAdminOrders, label: copy.tabs.orders },
  { to: commerceLaneText.paths.adminRefunds, label: copy.tabs.refunds },
  { to: paths.courseAdminProducts, label: copy.tabs.products },
  { to: paths.courseAdminInstructors, label: copy.tabs.instructors },
  { to: paths.courseAdminInvites, label: copy.tabs.invites },
  { to: paths.courseAdminCommissions, label: copy.tabs.commissions },
  { to: paths.courseAdminAlerts, label: copy.tabs.alerts },
  { to: paths.courseAdminReviews, label: copy.tabs.reviews, flag: 'courseReviews' },
  // Siempre a la vista del admin, con la bandera courseWaitlist prendida o no, para ver los registros y dar de baja
  { to: paths.courseAdminWaitlist, label: waitlistLaneText.admin.tab },
];

export function CourseAdminArea() {
  const tabs = TABS.filter((tab) => tab.flag === undefined || isFeatureEnabled(tab.flag));
  return (
    <RoleGuard allow={['admin', 'owner']} area="admin">
      <ScreenHeader title={copy.title} description={copy.description} />
      <nav aria-label={copy.tabsLabel} className="mb-4 flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              cn(
                'inline-flex min-h-touch items-center rounded-full border-[1.5px] px-4 font-semibold',
                isActive
                  ? 'border-primary bg-primary text-primary-fg'
                  : 'border-line-strong bg-surface text-fg hover:bg-muted',
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </RoleGuard>
  );
}

/** /admin/cursos lleva a la primera sección */
export function CourseAdminIndex() {
  return <Navigate to={paths.courseAdminAccess} replace />;
}
