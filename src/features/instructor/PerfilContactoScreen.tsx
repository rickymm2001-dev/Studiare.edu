// Perfil y contacto del instructor, con sus pestañas. Su perfil público, el WhatsApp con la sesión en vivo y su página de
// citas. Cada una depende de su bandera, y sin ninguna el apartado no sale. Lo dice panelMap.ts
import { lazy } from 'react';
import { SectionTabs } from '@/features/shared/panels/SectionTabs';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { OwnFrames } from './AlumnosScreen';

const tabs = panelsNav.instructorTabs.profile;

const InstructorProfileScreen = lazy(async () => ({
  default: (await import('./ProfileScreen')).InstructorProfileScreen,
}));
const InstructorSupportPanel = lazy(async () => ({
  default: (await import('@/features/support/StaffPanels')).InstructorSupportPanel,
}));
const BookingScreen = lazy(async () => ({
  default: (await import('./BookingScreen')).BookingScreen,
}));

const SCREENS = {
  [tabs.profile]: InstructorProfileScreen,
  [tabs.support]: InstructorSupportPanel,
  [tabs.booking]: BookingScreen,
};

// WhatsApp y sesión en vivo es de soporte y conserva el marco del panel
const OWN = [tabs.profile, tabs.booking];

export function PerfilContactoScreen() {
  return (
    <OwnFrames ids={OWN}>
      <SectionTabs screens={SCREENS} />
    </OwnFrames>
  );
}
