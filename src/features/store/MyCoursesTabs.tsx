// Las dos pestañas de Mis cursos, los cursos y las compras. Ricardo pidió unirlas en la lámina 4 del 28 de diciembre de
// 2026, porque para el alumno son lo mismo. Cada una conserva su dirección, así los enlaces guardados y los de los
// correos siguen llegando. Toman la forma de las pestañas de Estudio (StudyTabs) y son enlaces con aria-current
import { Link, useLocation } from 'react-router';
import { contentLaneText } from '@/i18n/lanes/content';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { cn } from '@/ui/cn';
import { segmentedItem, segmentedList } from '@/ui/components/segmented-classes';

const text = shellNavText.myCoursesTabs;
const TABS = [
  { to: contentLaneText.paths.myCourses, label: text.courses },
  { to: shellNavText.paths.purchases, label: text.purchases },
] as const;

export function MyCoursesTabs() {
  const { pathname } = useLocation();
  return (
    <nav aria-label={text.label} className={cn(segmentedList, 'w-fit')}>
      {TABS.map((tab) => {
        const active = pathname === tab.to;
        return (
          <Link
            key={tab.to}
            to={tab.to}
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
