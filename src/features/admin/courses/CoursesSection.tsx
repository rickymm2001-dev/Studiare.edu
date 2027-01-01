// Cursos de Administración, con sus pestañas. Precios, lo que espera aprobación, las encuestas de próximos cursos y los
// cupones. Cuáles salen y con qué nombre lo dice panelMap.ts. Cada una baja al abrirse. Precios y Por aprobar salen de la
// misma lectura (courseDesk.ts), así que aprobar algo se ve en las dos
import { lazy, use, useState } from 'react';
import { useLocation } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { approvalApi } from '@/data/admin/approval/api';
import { courseAdminApi } from '@/data/admin/courses/api';
import { courseDeletionApi } from '@/data/courses/deletion/api';
import { PanelPlaceContext } from '@/features/shared/panels/panelPlace';
import { activeTab } from '@/features/shared/panels/panelSections';
import { SectionTabs } from '@/features/shared/panels/SectionTabs';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { useAdminHome } from '../home/homeContext';
import { CourseDeskContext, useCourseDesk, type CourseDeskSources } from './courseDesk';
import { QUEUE_PARAMS } from './queueAddress';

const tabs = panelsNav.adminTabs.courses;

const CoursesPanel = lazy(async () => ({
  default: (await import('../CoursesPanel')).CoursesPanel,
}));
const ApprovalsPanel = lazy(async () => ({
  default: (await import('./ApprovalsPanel')).ApprovalsPanel,
}));
const WaitlistAdminScreen = lazy(async () => ({
  default: (await import('../WaitlistAdminScreen')).WaitlistAdminScreen,
}));
const CouponsAdminScreen = lazy(async () => ({
  default: (await import('../CouponsAdminScreen')).CouponsAdminScreen,
}));

const SCREENS = {
  [tabs.prices]: CoursesPanel,
  [tabs.approvals]: ApprovalsPanel,
  [tabs.waitlist]: WaitlistAdminScreen,
  [tabs.coupons]: CouponsAdminScreen,
};

export function CoursesSection({
  api = courseAdminApi,
  approval = approvalApi,
  deletion = courseDeletionApi,
  deletionEnabled = isFeatureEnabled('courseDeletion'),
}: Partial<CourseDeskSources>) {
  const place = use(PanelPlaceContext);
  const { search } = useLocation();
  const tab = place && !place.hidden ? activeTab(place.section, search)?.id : undefined;
  const reads = tab === tabs.prices || tab === tabs.approvals;
  // Una vez leído se queda, aunque se pase a otra pestaña
  const [needed, setNeeded] = useState(reads);
  if (reads && !needed) setNeeded(true);
  const desk = useCourseDesk(
    { api, approval, deletion, deletionEnabled },
    { needed, visit: place?.visit ?? 0 },
  );
  // Mientras la cola no se ha leído, como al entrar directo a Cupones, el número es el que ya tiene Administración
  const { attention } = useAdminHome();
  const waiting = desk.ready ? desk.queue.length : (attention?.approvals ?? 0);
  return (
    <CourseDeskContext value={desk}>
      <SectionTabs
        screens={SCREENS}
        counts={{ [tabs.approvals]: waiting }}
        ownParams={QUEUE_PARAMS}
      />
    </CourseDeskContext>
  );
}
