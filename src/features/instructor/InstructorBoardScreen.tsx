// Panel del instructor. Arma el menú de la izquierda con sus grupos y le da a Inicio cómo va cada apartado. El marco
// (PanelFrame) pinta el menú y el apartado de la dirección. La página de un curso cuelga de Mis cursos y va adentro
import {
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  House,
  IdCard,
  MessageCircle,
  Receipt,
  Users,
} from 'lucide-react';
import { lazy, useMemo } from 'react';
import { PanelFrame } from '@/features/shared/panels/PanelFrame';
import {
  HOME_SECTION,
  visibleGroups,
  type PanelGroup,
} from '@/features/shared/panels/panelSections';
import { RecountContext, usePanelStatus } from '@/features/shared/panels/panelStatus';
import { boardsText } from '@/i18n/lanes/boards';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { CoursesListPanel } from './CoursesListPanel';
import { instructorHomeReaders, type InstructorHomeReaders } from './home/homeData';
import { InstructorHomeContext } from './home/homeContext';
import { InstructorHomeSection } from './home/InstructorHomeSection';
import { instructorStatus } from './instructorStatus';

const text = boardsText.instructor;
const ids = panelsNav.instructorPanels;

const StudentsScreen = lazy(async () => ({
  default: (await import('./StudentsScreen')).StudentsScreen,
}));
const StudentDatesScreen = lazy(async () => ({
  default: (await import('./StudentDatesScreen')).StudentDatesScreen,
}));
const QuizResultsScreen = lazy(async () => ({
  default: (await import('./QuizResultsScreen')).QuizResultsScreen,
}));
const SalesScreen = lazy(async () => ({ default: (await import('./SalesScreen')).SalesScreen }));
const BookingScreen = lazy(async () => ({
  default: (await import('./BookingScreen')).BookingScreen,
}));
const InstructorSupportPanel = lazy(async () => ({
  default: (await import('@/features/support/StaffPanels')).InstructorSupportPanel,
}));
const InstructorProfileScreen = lazy(async () => ({
  default: (await import('./ProfileScreen')).InstructorProfileScreen,
}));

const GROUPS: readonly PanelGroup[] = [
  {
    title: null,
    sections: [
      {
        id: HOME_SECTION,
        title: panelFrameText.home,
        heading: text.title,
        icon: House,
        bare: true,
        Content: InstructorHomeSection,
      },
    ],
  },
  {
    title: text.groups.teach,
    sections: [
      {
        id: ids.courses,
        ...text.panels.courses,
        icon: BookOpen,
        also: ['materias'],
        Content: CoursesListPanel,
      },
      // Solo agregados del grupo. Depende de la migración de resultados, y sin ella el apartado lo dice adentro
      { id: ids.results, ...text.panels.results, icon: ChartColumn, Content: QuizResultsScreen },
    ],
  },
  {
    title: text.groups.students,
    sections: [
      { id: ids.students, ...text.panels.students, icon: Users, Content: StudentsScreen },
      // Las fechas que los alumnos no marcaron como privadas. Depende de la migración de fechas del alumno
      {
        id: ids.dates,
        ...text.panels.dates,
        icon: CalendarDays,
        Content: StudentDatesScreen,
        flag: 'studentDates',
      },
      // El alumno solo ve el botón Agendar asesoría con courseBooking (MyCoursesScreen). Sin ella el apartado no sale,
      // para no ofrecer una herramienta que no le llega a nadie
      {
        id: ids.booking,
        ...text.panels.booking,
        icon: CalendarClock,
        Content: BookingScreen,
        flag: 'courseBooking',
      },
      // WhatsApp de dudas y sesión semanal en Meet. Depende de la migración del seguimiento
      {
        id: ids.support,
        ...text.panels.support,
        icon: MessageCircle,
        Content: InstructorSupportPanel,
        flag: 'courseSupport',
      },
    ],
  },
  {
    title: text.groups.account,
    sections: [
      { id: ids.sales, ...text.panels.sales, icon: Receipt, Content: SalesScreen },
      // El perfil público depende de la migración de instructores. Sin la bandera no sale
      {
        id: ids.profile,
        ...text.panels.profile,
        icon: IdCard,
        Content: InstructorProfileScreen,
        flag: 'instructorProfiles',
      },
    ],
  },
];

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
