// Comunidad de Administración, con sus pestañas. El seguimiento por WhatsApp y Meet, las reseñas de los cursos y la encuesta
// de exalumnos. Cada una depende de su bandera, y sin ninguna el apartado no sale. Lo dice panelMap.ts
import { lazy } from 'react';
import { SectionTabs } from '@/features/shared/panels/SectionTabs';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { useAdminHome } from '../home/homeContext';

const tabs = panelsNav.adminTabs.community;

const AdminSupportPanel = lazy(async () => ({
  default: (await import('@/features/support/StaffPanels')).AdminSupportPanel,
}));
const ReviewsAdminScreen = lazy(async () => ({
  default: (await import('../ReviewsAdminScreen')).ReviewsAdminScreen,
}));
const AlumniReviewsAdmin = lazy(async () => ({
  default: (await import('@/features/alumniReviews/AlumniReviewsAdmin')).AlumniReviewsAdmin,
}));

const SCREENS = {
  [tabs.support]: AdminSupportPanel,
  [tabs.reviews]: ReviewsAdminScreen,
  [tabs.alumni]: AlumniReviewsAdmin,
};

export function CommunityPanel() {
  const { attention } = useAdminHome();
  return (
    <SectionTabs screens={SCREENS} counts={{ [tabs.alumni]: attention?.alumniReviews ?? 0 }} />
  );
}
