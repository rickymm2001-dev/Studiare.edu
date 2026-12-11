// Migas de pan de la ficha de curso. Cursos, materia y curso actual, que no es enlace y lleva aria-current
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { catalogPath, subjectPath } from '@/features/store/paths';
import { t } from '@/i18n/es-MX';

const text = t.lanes.catalog.detail;
const link =
  'inline-flex min-h-11 items-center rounded-sm underline underline-offset-4 hover:text-fg';

export function Breadcrumbs({
  subjectSlug,
  subjectTitle,
  courseTitle,
}: {
  subjectSlug: string;
  subjectTitle: string;
  courseTitle: string;
}) {
  return (
    <nav aria-label={text.breadcrumbLabel} className="text-sm text-fg-muted">
      <ol className="m-0 flex list-none flex-wrap items-center gap-x-1 p-0">
        <li>
          <Link to={catalogPath} className={link}>
            {text.crumbCatalog}
          </Link>
        </li>
        <li aria-hidden>
          <ChevronRight className="size-4" />
        </li>
        <li>
          <Link to={subjectPath(subjectSlug)} className={link}>
            {subjectTitle}
          </Link>
        </li>
        <li aria-hidden>
          <ChevronRight className="size-4" />
        </li>
        <li aria-current="page" className="min-w-0 font-semibold text-fg">
          {courseTitle}
        </li>
      </ol>
    </nav>
  );
}
