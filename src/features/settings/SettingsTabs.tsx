// Configuración de pregrado en tres pestañas, Perfil, Apariencia y Privacidad y datos, como en la maqueta de interiores. La pestaña
// abierta vive en la dirección, con las mismas anclas de siempre, así que #perfil, #privacidad, #facturas y los enlaces viejos
// con ?seccion= abren la que toca. El ENARM sigue en una sola página (SettingsScreen.tsx)
import { LockKeyhole, SunMoon, UserRound } from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { settingsTabsText } from '@/i18n/lanes/settingsTabs';
import { Tabs, type TabOption } from '@/ui/components/tabs';
import type { ReadySession } from '../shared/RequireSession';
import { AppearanceTab } from './AppearanceTab';
import { PrivacyTab } from './PrivacyTab';
import { ProfileTab } from './ProfileTab';
import {
  requestedCard,
  requestedSection,
  requestedTab,
  settingsPath,
  type SettingsTab,
} from './sections';

export function SettingsTabs({ session }: { session: ReadySession }) {
  const { hash } = useLocation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const seccion = params.get('seccion');
  const card =
    requestedCard(hash) ?? (requestedSection(hash, seccion) === 'carga' ? 'carga' : null);
  const names = settingsTabsText.tabs;
  const tabs: TabOption<SettingsTab>[] = [
    {
      id: 'perfil',
      label: names.perfil,
      icon: <UserRound aria-hidden />,
      panel: <ProfileTab session={session} card={card} />,
    },
    {
      id: 'apariencia',
      label: names.apariencia,
      icon: <SunMoon aria-hidden />,
      panel: <AppearanceTab />,
    },
    {
      id: 'privacidad',
      label: names.privacidad,
      icon: <LockKeyhole aria-hidden />,
      panel: <PrivacyTab session={session} />,
    },
  ];
  return (
    <Tabs
      label={settingsTabsText.tabsLabel}
      tabs={tabs}
      value={requestedTab(hash, seccion)}
      onChange={(tab) => {
        // Reemplaza la entrada, para que Atrás salga de Configuración y no recorra las pestañas
        void navigate(settingsPath(tab), { replace: true, preventScrollReset: true });
      }}
      // La pestaña abierta va en pastel con borde cielo. El primer hijo de la barra es su marca
      listClassName="border border-line bg-surface max-sm:w-full max-sm:[&>[role=tab]]:min-h-touch max-sm:[&>[role=tab]]:flex-1 max-sm:[&>[role=tab]]:justify-center max-sm:[&>[role=tab]]:px-2 max-sm:[&_svg]:hidden [&>span:first-child]:border-indicator [&>span:first-child]:bg-primary-soft"
    />
  );
}
