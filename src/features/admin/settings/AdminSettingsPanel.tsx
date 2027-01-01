// Ajustes de Administración, con sus pestañas. La configuración de siempre, las funciones y las reglas, la bitácora de lo que
// cada quien cambió y el sitio. Cuáles salen y con qué nombre lo dice panelMap.ts. Cada una baja al abrirse
import { lazy } from 'react';
import { SectionTabs } from '@/features/shared/panels/SectionTabs';
import { panelsNav } from '@/i18n/lanes/panelsNav';

const tabs = panelsNav.adminTabs.settings;

const SettingsScreen = lazy(async () => ({
  default: (await import('../board/SettingsScreen')).SettingsScreen,
}));
const SettingsPanel = lazy(async () => ({
  default: (await import('./SettingsPanel')).SettingsPanel,
}));
const ActionLogPanel = lazy(async () => ({
  default: (await import('../log/ActionLogPanel')).ActionLogPanel,
}));
const SitePanel = lazy(async () => ({ default: (await import('../SitePanel')).SitePanel }));

const SCREENS = {
  [tabs.general]: SettingsScreen,
  [tabs.features]: SettingsPanel,
  [tabs.log]: ActionLogPanel,
  [tabs.site]: SitePanel,
};

export function AdminSettingsPanel() {
  return <SectionTabs screens={SCREENS} />;
}
