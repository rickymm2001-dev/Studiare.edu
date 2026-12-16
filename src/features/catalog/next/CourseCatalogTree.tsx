// La columna izquierda del catálogo. Desde el PPT de vistas editado por Ricardo el 16 de diciembre de 2026 (lámina 2)
// es una lista sencilla con el título de cada curso, sin isotipo y sin el árbol de unidades y clases, y debajo una
// nota que invita a abrir el curso para conocer su temario. Cada título lleva a la ficha del curso. Un curso próximo
// sale al final con Próximamente. En el teléfono los renglones crecen a 44 px para tocarse con el dedo
import { Link } from 'react-router';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { coursePath } from '@/features/store/paths';
import { waitlistPath } from '@/features/waitlist/waitlistPath';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { cn } from '@/ui/cn';
import type { CatalogCourse } from './CourseCatalogModel';

const text = courseCatalogLaneText.tree;

/** Renglón de la lista. 14 px en computadora, como en la lámina */
const row =
  'm-0 flex items-center text-[0.875rem] leading-[1.0625rem] tracking-[-0.0175rem] text-fg max-lg:min-h-11';
const link = 'rounded-xs text-fg no-underline hover:text-heading hover:underline';

export interface CourseCatalogTreeProps {
  courses: readonly CatalogCourse[];
  upcoming: readonly UpcomingCourse[];
  className?: string;
}

export function CourseCatalogTree({ courses, upcoming, className }: CourseCatalogTreeProps) {
  return (
    <div className={cn('flex flex-col gap-[2.6rem] max-lg:gap-4', className)}>
      <ul className="m-0 flex list-none flex-col gap-[0.75rem] p-0 max-lg:gap-0">
        {courses.map(({ subject }) => (
          <li key={subject.id} data-tree-course>
            <h3 className={row}>
              <Link to={coursePath(subject.slug)} className={cn(link, 'min-w-0')}>
                {subject.title}
              </Link>
            </h3>
          </li>
        ))}
        {upcoming.map((course) => (
          <li key={course.slug} data-tree-upcoming>
            <h3 className={cn(row, 'flex-wrap gap-x-1.5')}>
              <Link to={waitlistPath(course.slug)} className={cn(link, 'min-w-0')}>
                {course.title}
              </Link>
              <span className="text-[0.775rem] font-normal text-fg-muted">{text.soon}</span>
            </h3>
          </li>
        ))}
      </ul>
      {courses.length > 0 ? (
        <p className="m-0 max-w-[11rem] text-[0.775rem] leading-[0.9375rem] text-fg max-lg:max-w-none">
          {text.hint}
        </p>
      ) : null}
    </div>
  );
}
