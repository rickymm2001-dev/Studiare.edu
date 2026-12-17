// La columna izquierda de la tienda. Desde el 17 de diciembre de 2026 la tienda y la ficha son una sola pantalla
// (borrador aprobado por Ricardo). Cada renglón lleva el título del curso con sus unidades y clases debajo, y abre su
// ficha a la derecha sin salir de /cursos. Las evaluaciones solo se dicen si el servidor las contó. El curso elegido va marcado con una barra marina a la izquierda y un fondo
// suave, sin recuadro de color sólido. La búsqueda y el orden se conservan al cambiar de curso. Un curso próximo sale
// al final con Próximamente y lleva a su registro anticipado. En el teléfono la lista va en una fila que se desliza
import { Link, useSearchParams } from 'react-router';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { coursePath } from '@/features/store/paths';
import { waitlistPath } from '@/features/waitlist/waitlistPath';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { cn } from '@/ui/cn';
import type { CatalogCourse } from './CourseCatalogModel';

const text = courseCatalogLaneText;

const item =
  'flex min-w-0 flex-col justify-center rounded-r-md border-l-[3px] px-3 py-2 no-underline max-lg:min-h-11 max-lg:rounded-md max-lg:border max-lg:border-l-[3px] max-lg:whitespace-nowrap';
const title = 'text-[0.875rem] leading-[1.0625rem] font-bold tracking-[-0.0175rem]';
const meta = 'mt-0.5 text-[0.75rem] leading-4 font-normal text-fg-muted';

export interface CourseCatalogTreeProps {
  courses: readonly CatalogCourse[];
  upcoming: readonly UpcomingCourse[];
  /** El curso que se ve a la derecha */
  selectedSlug: string | null;
  className?: string;
}

export function CourseCatalogTree({
  courses,
  upcoming,
  selectedSlug,
  className,
}: CourseCatalogTreeProps) {
  const [params] = useSearchParams();
  // Solo la búsqueda y el orden pasan de un curso a otro. La pestaña y la unidad abierta son de cada curso
  const keep = new URLSearchParams();
  for (const key of ['q', 'orden']) {
    const value = params.get(key);
    if (value) keep.set(key, value);
  }
  const search = keep.toString();

  return (
    <ul
      className={cn(
        'm-0 flex list-none gap-1 p-0 lg:flex-col max-lg:-mx-1 max-lg:gap-2 max-lg:overflow-x-auto max-lg:px-1 max-lg:pb-1',
        className,
      )}
    >
      {courses.map((course) => {
        const { subject } = course;
        const active = subject.slug === selectedSlug;
        return (
          <li key={subject.id} data-tree-course className="flex-none lg:flex-auto">
            <Link
              to={{ pathname: coursePath(subject.slug), search: search ? `?${search}` : '' }}
              aria-current={active ? 'page' : undefined}
              className={cn(
                item,
                active
                  ? 'border-primary bg-primary-soft text-heading'
                  : 'border-transparent text-fg hover:bg-muted hover:text-heading max-lg:border-line',
              )}
            >
              <span className={title}>{subject.title}</span>
              <span className={meta}>
                {[
                  text.card.units(course.units),
                  text.card.lessons(course.lessons),
                  ...(course.quizzes !== null && course.quizzes > 0
                    ? [text.card.quizzes(course.quizzes)]
                    : []),
                ].join(' · ')}
              </span>
            </Link>
          </li>
        );
      })}
      {upcoming.map((course) => (
        <li key={course.slug} data-tree-upcoming className="flex-none lg:flex-auto">
          <Link
            to={waitlistPath(course.slug)}
            className={cn(
              item,
              'border-transparent text-fg-muted hover:bg-muted max-lg:border-line',
            )}
          >
            <span className={title}>{course.title}</span>
            <span className={meta}>{text.tree.soon}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
