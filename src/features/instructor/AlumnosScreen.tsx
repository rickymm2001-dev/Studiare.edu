// Alumnos del instructor, con sus pestañas. La lista, los resultados de sus cuestionarios y las fechas de examen, que
// dependen de studentDates. Cuáles salen y con qué nombre lo dice panelMap.ts. Cada una baja al abrirse
import { lazy, use, useMemo, type ReactNode } from 'react';
import { PanelPlaceContext } from '@/features/shared/panels/panelPlace';
import { SectionTabs } from '@/features/shared/panels/SectionTabs';
import { panelsNav } from '@/i18n/lanes/panelsNav';

const tabs = panelsNav.instructorTabs.students;

const StudentsScreen = lazy(async () => ({
  default: (await import('./StudentsScreen')).StudentsScreen,
}));
const QuizResultsScreen = lazy(async () => ({
  default: (await import('./QuizResultsScreen')).QuizResultsScreen,
}));
const StudentDatesScreen = lazy(async () => ({
  default: (await import('./StudentDatesScreen')).StudentDatesScreen,
}));

const SCREENS = {
  [tabs.list]: StudentsScreen,
  [tabs.results]: QuizResultsScreen,
  [tabs.dates]: StudentDatesScreen,
};

/**
 * Las pestañas de ids ponen sus propias tarjetas, así que van sin el marco blanco del panel. Las demás lo conservan.
 * Sin esto quedaría una tarjeta dentro de otra
 */
export function OwnFrames({ ids, children }: { ids: readonly string[]; children: ReactNode }) {
  const place = use(PanelPlaceContext);
  const own = useMemo(
    () =>
      place && {
        ...place,
        section: {
          ...place.section,
          tabs: (place.section.tabs ?? []).map((tab) =>
            ids.includes(tab.id) ? { ...tab, bare: true } : tab,
          ),
        },
      },
    [place, ids],
  );
  return <PanelPlaceContext value={own}>{children}</PanelPlaceContext>;
}

const OWN = [tabs.list, tabs.dates];

export function AlumnosScreen() {
  return (
    <OwnFrames ids={OWN}>
      <SectionTabs screens={SCREENS} />
    </OwnFrames>
  );
}
