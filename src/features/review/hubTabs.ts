// Las pestañas de estudio cuando Repasar y Mazos van en una sola pantalla. Ahí Repasar ya trae los mazos y la búsqueda,
// así que sus pestañas de antes no salen. Son las mismas en Repasar, en Apuntes y en el simulador
import { screenPath } from '@/app/screens';
import { isFeatureEnabled } from '@/config/featureFlags';
import { t } from '@/i18n/es-MX';

export const hubTabs = (): { key: string; path: string; label: string }[] => [
  { key: 'review', path: screenPath('review'), label: t.studyTabs.review },
  ...(isFeatureEnabled('courseArea')
    ? [{ key: 'outlines', path: screenPath('outlines'), label: t.navItems.outlines }]
    : []),
  ...(isFeatureEnabled('partialExam')
    ? [{ key: 'exam', path: t.lanes.exam.paths.index, label: t.lanes.exam.tab }]
    : []),
];
