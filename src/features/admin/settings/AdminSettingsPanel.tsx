// Ajustes de Administración, con sus pestañas. La configuración de siempre, las funciones, las reglas, la bitácora de lo que
// cada quien cambió y el sitio. Cuáles salen y con qué nombre lo dice panelMap.ts. Cada una baja al abrirse
import { createContext, lazy, use, useCallback, useMemo, useState } from 'react';
import { adminSettingsApi } from '@/data/admin/settings/api';
import type { AdminSettingsApi } from '@/data/admin/settings/types';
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

/** Lo que comparten Funciones y Reglas. Si el servidor no deja guardar en una, la otra también queda en lectura */
const Access = createContext<{
  api: AdminSettingsApi;
  writable: boolean;
  onUnavailable: () => void;
}>({ api: adminSettingsApi, writable: true, onUnavailable: () => undefined });

const FlagsTab = () => <SettingsPanel part="flags" {...use(Access)} />;
const RulesTab = () => <SettingsPanel part="rules" {...use(Access)} />;

const SCREENS = {
  [tabs.general]: SettingsScreen,
  [tabs.features]: FlagsTab,
  [tabs.rules]: RulesTab,
  [tabs.log]: ActionLogPanel,
  [tabs.site]: SitePanel,
};

export function AdminSettingsPanel({ api = adminSettingsApi }: { api?: AdminSettingsApi }) {
  // Se sabe hasta el primer intento de guardar
  const [writable, setWritable] = useState(true);
  const onUnavailable = useCallback(() => {
    setWritable(false);
  }, []);
  const access = useMemo(() => ({ api, writable, onUnavailable }), [api, writable, onUnavailable]);
  return (
    <Access value={access}>
      <SectionTabs screens={SCREENS} />
    </Access>
  );
}
