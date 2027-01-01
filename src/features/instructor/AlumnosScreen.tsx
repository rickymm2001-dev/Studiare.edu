// Alumnos del instructor, con sus pestañas. La lista, los resultados de sus cuestionarios y las fechas de examen, que
// dependen de studentDates. Cuáles salen y con qué nombre lo dice panelMap.ts. Cada una baja al abrirse
import { lazy } from 'react';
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

export function AlumnosScreen() {
  return <SectionTabs screens={SCREENS} />;
}
