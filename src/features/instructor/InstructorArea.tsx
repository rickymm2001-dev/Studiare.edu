// Marco del panel del instructor (D1). Instructor, admin y dueño, y solo en la construcción de pregrado. La revisión
// de verdad la hace la base en cada función, esta guarda solo evita mostrar un panel que no va a responder. Reúne las
// secciones en una barra de enlaces y cada una se carga aparte
import { NavLink, Navigate, Outlet } from 'react-router';
import { RoleGuard } from '@/app/layout/RoleGuard';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { cn } from '@/ui/cn';

const { paths, instructor: copy } = panelsLaneText;

const TABS: readonly { to: string; label: string; flag?: FeatureFlag }[] = [
  { to: paths.instructorSubjects, label: copy.tabs.subjects },
  { to: paths.instructorStudents, label: copy.tabs.students },
  { to: paths.instructorSales, label: copy.tabs.sales },
  { to: paths.instructorBooking, label: copy.tabs.booking },
  // El perfil público depende de la migración de instructores. Sin la bandera la pestaña no sale
  {
    to: paths.instructorProfile,
    label: instructorsLaneText.panel.tab,
    flag: 'instructorProfiles',
  },
];

export function InstructorArea() {
  const tabs = TABS.filter((tab) => tab.flag === undefined || isFeatureEnabled(tab.flag));
  return (
    <RoleGuard allow={['instructor', 'admin', 'owner']} area="admin">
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

/** /instructor lleva a Mis materias */
export function InstructorIndex() {
  return <Navigate to={paths.instructorSubjects} replace />;
}
