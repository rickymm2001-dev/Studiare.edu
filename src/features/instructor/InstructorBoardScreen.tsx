// Panel del instructor, una sola pantalla. Sus cursos abiertos al llegar y abajo, cerrados, sus alumnos, los resultados
// de sus cuestionarios, sus ventas y su página de citas. Antes eran cinco pestañas. Solo el contenido de un curso tiene página propia
import {
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  IdCard,
  MessageCircle,
  Receipt,
  Users,
} from 'lucide-react';
import { lazy } from 'react';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled, type FeatureFlag } from '@/config/featureFlags';
import { PanelBoard, type BoardPanel } from '@/features/shared/panels/PanelBoard';
import { RecountContext, usePanelStatus } from '@/features/shared/panels/panelStatus';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { CoursesListPanel } from './CoursesListPanel';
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

const PANELS: readonly (BoardPanel & { flag?: FeatureFlag })[] = [
  { id: ids.courses, ...text.panels.courses, icon: BookOpen, Content: CoursesListPanel },
  { id: ids.students, ...text.panels.students, icon: Users, Content: StudentsScreen },
  // Las fechas que los alumnos no marcaron como privadas. Depende de la migración de fechas del alumno
  {
    id: ids.dates,
    ...text.panels.dates,
    icon: CalendarDays,
    Content: StudentDatesScreen,
    flag: 'studentDates',
  },
  // Solo agregados del grupo. Depende de la migración de resultados, y sin ella el panel lo dice adentro
  { id: ids.results, ...text.panels.results, icon: ChartColumn, Content: QuizResultsScreen },
  { id: ids.sales, ...text.panels.sales, icon: Receipt, Content: SalesScreen },
  { id: ids.booking, ...text.panels.booking, icon: CalendarClock, Content: BookingScreen },
  // WhatsApp de dudas y sesión semanal en Meet. Depende de la migración del seguimiento
  {
    id: ids.support,
    ...text.panels.support,
    icon: MessageCircle,
    Content: InstructorSupportPanel,
    flag: 'courseSupport',
  },
  // El perfil público depende de la migración de instructores. Sin la bandera el panel no sale
  {
    id: ids.profile,
    ...text.panels.profile,
    icon: IdCard,
    Content: InstructorProfileScreen,
    flag: 'instructorProfiles',
  },
];

export function InstructorBoardScreen() {
  const { lines, recount } = usePanelStatus(instructorStatus);
  const panels = PANELS.filter(
    (panel) => panel.flag === undefined || isFeatureEnabled(panel.flag),
  ).map((panel) => ({ ...panel, ...lines[panel.id] }));
  return (
    <>
      <ScreenHeader title={text.title} />
      <RecountContext value={recount}>
        <PanelBoard label={text.panelsLabel} panels={panels} defaultOpen={ids.courses} />
      </RecountContext>
    </>
  );
}
