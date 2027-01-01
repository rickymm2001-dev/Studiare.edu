// Cursos de Administración, con sus pestañas. Precios, las encuestas de próximos cursos y los cupones. Cuáles salen y con
// qué nombre lo dice panelMap.ts. Cada una baja al abrirse
import { lazy } from 'react';
import { SectionTabs } from '@/features/shared/panels/SectionTabs';
import { panelsNav } from '@/i18n/lanes/panelsNav';

const tabs = panelsNav.adminTabs.courses;

const CoursesPanel = lazy(async () => ({
  default: (await import('../CoursesPanel')).CoursesPanel,
}));
const WaitlistAdminScreen = lazy(async () => ({
  default: (await import('../WaitlistAdminScreen')).WaitlistAdminScreen,
}));
const CouponsAdminScreen = lazy(async () => ({
  default: (await import('../CouponsAdminScreen')).CouponsAdminScreen,
}));

const SCREENS = {
  [tabs.prices]: CoursesPanel,
  [tabs.waitlist]: WaitlistAdminScreen,
  [tabs.coupons]: CouponsAdminScreen,
};

export function CoursesSection() {
  return <SectionTabs screens={SCREENS} />;
}
