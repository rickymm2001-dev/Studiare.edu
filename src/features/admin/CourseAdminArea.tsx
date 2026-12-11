// Marco del panel de cursos del administrador (D2). Solo admin y dueño, y solo en la construcción de
// pregrado. Reúne las secciones en una barra de enlaces y cada una se carga aparte. La revisión de verdad
// la hace la base en cada función, esta guarda solo evita mostrar un panel que no va a responder.
// Devoluciones (B2) es una pestaña más. /admin/devoluciones redirige aquí
import { useEffect, useRef } from 'react';
import { NavLink, Navigate, Outlet, useLocation } from 'react-router';
import { RoleGuard } from '@/app/layout/RoleGuard';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import { blogLaneText } from '@/i18n/lanes/blog';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { cn } from '@/ui/cn';

const { paths, courseAdmin: copy } = panelsLaneText;

const TABS: readonly { to: string; label: string; flag?: FeatureFlag }[] = [
  { to: paths.courseAdminAccess, label: copy.tabs.access },
  { to: paths.courseAdminOrders, label: copy.tabs.orders },
  { to: paths.courseAdminRefunds, label: copy.tabs.refunds },
  { to: paths.courseAdminProducts, label: copy.tabs.products },
  { to: paths.courseAdminInstructors, label: copy.tabs.instructors },
  { to: paths.courseAdminInvites, label: copy.tabs.invites },
  { to: paths.courseAdminCommissions, label: copy.tabs.commissions },
  { to: paths.courseAdminAlerts, label: copy.tabs.alerts },
  { to: paths.courseAdminReviews, label: copy.tabs.reviews, flag: 'courseReviews' },
  // Los cupones dependen de las migraciones del carrito. Sin la bandera la pestaña no sale
  { to: paths.courseAdminCoupons, label: copy.tabs.coupons, flag: 'courseCart' },
  // Los perfiles públicos dependen de la migración de instructores. Sin la bandera la pestaña no sale
  {
    to: paths.courseAdminProfiles,
    label: instructorsLaneText.admin.tab,
    flag: 'instructorProfiles',
  },
  // El blog depende de su migración. Sin la bandera la pestaña no sale
  { to: paths.courseAdminBlog, label: blogLaneText.admin.tab, flag: 'blog' },
  // Siempre a la vista del admin, con la bandera courseWaitlist prendida o no, para ver los registros y dar de baja
  { to: paths.courseAdminWaitlist, label: waitlistLaneText.admin.tab },
];

export function CourseAdminArea() {
  const tabs = TABS.filter((tab) => tab.flag === undefined || isFeatureEnabled(tab.flag));
  const nav = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  // En el teléfono las pestañas van en una sola fila que se desliza. La activa se acerca a la vista
  useEffect(() => {
    const active = nav.current?.querySelector('[aria-current="page"]');
    if (active instanceof HTMLElement && typeof active.scrollIntoView === 'function') {
      active.scrollIntoView({ inline: 'center', block: 'nearest' });
    }
  }, [pathname]);
  return (
    <RoleGuard allow={['admin', 'owner']} area="admin">
      <ScreenHeader title={copy.title} description={copy.description} />
      <nav
        ref={nav}
        aria-label={copy.tabsLabel}
        className="mb-4 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
      >
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              cn(
                'inline-flex min-h-touch shrink-0 items-center whitespace-nowrap rounded-full border-[1.5px] px-4 font-semibold',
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
