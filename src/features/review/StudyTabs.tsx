// Pestañas de Repasar, Mazos y Buscar tarjetas (D-087, D-085, B4). Son una sola sección de la
// navegación y el alumno pasa de elegir qué repasar a administrar sus mazos sin buscar otra sección.
// Cada pestaña es su propia ruta, así los enlaces de siempre a Mazos siguen funcionando. Toman la
// forma de las pestañas de toda la app (H01 de la revisión de diseño de B2) y siguen siendo enlaces
// con aria-current. En el ENARM Apuntes tiene su lugar en el menú (comentario 12, B3). En pregrado el menú
// solo trae Estudio y Apuntes vuelve a ser la cuarta pestaña (replanteo).
import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router';
import { screenPath } from '@/app/screens';
import { isFeatureEnabled } from '@/config/featureFlags';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { segmentedItem, segmentedList, segmentedScroll } from '@/ui/components/segmented-classes';

const TABS = [
  { key: 'review', path: screenPath('review'), label: t.studyTabs.review },
  { key: 'decks', path: screenPath('decks'), label: t.studyTabs.decks },
  { key: 'explore', path: screenPath('explore'), label: t.studyTabs.explore },
] as const;

const OUTLINES_TAB = {
  key: 'outlines',
  path: screenPath('outlines'),
  label: t.navItems.outlines,
} as const;

// El simulador de parcial, solo con la bandera partialExam (docs/SIMULADOR_DE_PARCIAL.md)
const EXAM_TAB = {
  key: 'exam',
  path: t.lanes.exam.paths.index,
  label: t.lanes.exam.tab,
} as const;

// Tarjetas desde tus archivos, solo con la bandera fileCards (docs/TARJETAS_DESDE_ARCHIVOS.md)
const FILE_CARDS_TAB = {
  key: 'fileCards',
  path: t.lanes.fileCards.paths.index,
  label: t.lanes.fileCards.tab,
} as const;

export function StudyTabs() {
  const { pathname } = useLocation();
  const base = isFeatureEnabled('courseArea') ? [...TABS, OUTLINES_TAB] : TABS;
  const withExam = isFeatureEnabled('partialExam') ? [...base, EXAM_TAB] : base;
  const tabs = isFeatureEnabled('fileCards') ? [...withExam, FILE_CARDS_TAB] : withExam;
  const navRef = useRef<HTMLElement>(null);
  // Si la fila no cabe en el teléfono, la pestaña abierta queda a la vista. Solo se mueve la fila, nunca la página
  useEffect(() => {
    const row = navRef.current;
    const current = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !current) return;
    row.scrollLeft = current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2;
  }, [pathname]);
  return (
    <nav
      ref={navRef}
      aria-label={t.studyTabs.label}
      className={cn(segmentedList, segmentedScroll, 'w-fit')}
    >
      {tabs.map((tab) => {
        const active = pathname === tab.path;
        return (
          <Link
            key={tab.key}
            to={tab.path}
            aria-current={active ? 'page' : undefined}
            className={segmentedItem(active)}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
