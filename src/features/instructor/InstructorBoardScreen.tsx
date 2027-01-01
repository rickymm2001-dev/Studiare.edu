// Panel del instructor. Le pone su pantalla a cada apartado del menú y le da a Resumen cómo va cada apartado. El marco
// (PanelFrame) pinta el menú y el apartado de la dirección. La página de un curso cuelga de Mis cursos y va adentro
import { lazy, useMemo } from 'react';
import { PanelFrame } from '@/features/shared/panels/PanelFrame';
import { groupOf, INSTRUCTOR_PLACES } from '@/features/shared/panels/panelMap';
import { HOME_SECTION, visibleGroups } from '@/features/shared/panels/panelSections';
import { RecountContext, usePanelStatus } from '@/features/shared/panels/panelStatus';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { CoursesListPanel } from './CoursesListPanel';
import { instructorHomeReaders, type InstructorHomeReaders } from './home/homeData';
import { InstructorHomeContext } from './home/homeContext';
import { InstructorHomeSection } from './home/InstructorHomeSection';
import { instructorStatus } from './instructorStatus';

const text = boardsText.instructor;
const ids = panelsNav.instructorPanels;

const AlumnosScreen = lazy(async () => ({
  default: (await import('./AlumnosScreen')).AlumnosScreen,
}));
const SalesScreen = lazy(async () => ({ default: (await import('./SalesScreen')).SalesScreen }));
const PerfilContactoScreen = lazy(async () => ({
  default: (await import('./PerfilContactoScreen')).PerfilContactoScreen,
}));

// Los apartados, sus pestañas y sus banderas viven en panelMap.ts. Aquí va la pantalla de cada uno
const GROUPS = groupOf(INSTRUCTOR_PLACES, {
  [HOME_SECTION]: InstructorHomeSection,
  [ids.courses]: CoursesListPanel,
  [ids.students]: AlumnosScreen,
  [ids.sales]: SalesScreen,
  [ids.profile]: PerfilContactoScreen,
});

export function InstructorBoardScreen({
  readers = instructorHomeReaders,
}: {
  readers?: InstructorHomeReaders;
}) {
  const { lines, recount } = usePanelStatus(instructorStatus);
  const sections = useMemo(
    () =>
      visibleGroups(GROUPS)
        .flatMap((group) => group.sections)
        .filter((section) => section.id !== HOME_SECTION),
    [],
  );
  return (
    <RecountContext value={recount}>
      <InstructorHomeContext value={{ lines, sections, readers }}>
        <PanelFrame
          base={panelsNav.paths.instructor}
          label={text.panelsLabel}
          name={text.panelsName}
          groups={GROUPS}
          lines={lines}
        />
      </InstructorHomeContext>
    </RecountContext>
  );
}
