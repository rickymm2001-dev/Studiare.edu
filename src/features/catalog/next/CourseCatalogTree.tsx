// La columna izquierda de la tienda. Cada curso lleva su icono con el tono de su materia, su título y, abajo, su precio o
// lo que el alumno ya tiene de él. Abre su ficha en el centro sin salir de /cursos. El elegido va con su borde y en pastel.
// Un curso próximo sale al final con Próximamente y abre ahí mismo su registro anticipado. En una ventana angosta y en el
// teléfono la lista va en una fila que se desliza, solo con el icono y el título, y el elegido queda a la vista
import { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { coursePath } from '@/features/store/paths';
import { t } from '@/i18n/es-MX';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { cn } from '@/ui/cn';
import { SubjectTile } from '@/ui/components/subject-tile';
import { revealDelta } from '../tabsScroll';
import { upcomingPath, type CatalogCourse, type CourseHolding } from './CourseCatalogModel';
import { subjectLook } from './subjectLook';

const text = courseCatalogLaneText;

/** Lo que queda junto al elegido en la fila, para que asome el curso vecino */
const PEEK = 40;

function TreeItem({
  slug,
  to,
  title,
  note,
  noteAlways = false,
  active,
}: {
  slug: string;
  to: string;
  title: string;
  note: string | null;
  /** La nota también se ve en la fila que se desliza */
  noteAlways?: boolean;
  active: boolean;
}) {
  const look = subjectLook(slug);
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'press flex h-full min-h-touch min-w-0 items-center gap-3 rounded-lg border p-2.5 no-underline max-xl:gap-2 max-xl:rounded-full max-xl:py-1.5 max-xl:pr-4 max-xl:pl-1.5',
        // Un título muy largo va en dos renglones, para que el elegido quepa entero en el teléfono y asome el curso de junto
        'max-xl:max-w-[min(17rem,100vw-5rem)]',
        active
          ? 'border-indicator bg-primary-soft text-heading'
          : 'border-line bg-surface text-fg hover:border-indicator',
      )}
    >
      <SubjectTile
        tone={look.tone}
        icon={look.icon}
        className={cn(
          'max-xl:size-8 max-xl:rounded-full max-xl:[&_svg]:size-4',
          active && 'bg-surface',
        )}
      />
      <span className="flex min-w-0 flex-col">
        <span
          data-tree-title=""
          className="min-w-0 text-base leading-snug font-bold break-words max-xl:line-clamp-2"
        >
          {title}
        </span>
        {note === null ? null : (
          <span
            data-tree-note=""
            className={cn(
              'text-sm leading-snug',
              active ? 'text-fg' : 'text-fg-muted',
              !noteAlways && 'max-xl:sr-only',
            )}
          >
            {note}
          </span>
        )}
      </span>
    </Link>
  );
}

export interface CourseCatalogTreeProps {
  courses: readonly CatalogCourse[];
  upcoming: readonly UpcomingCourse[];
  /** Lo que el alumno ya tiene de cada curso, por id de materia */
  holdings: ReadonlyMap<string, CourseHolding>;
  /** El curso que se ve en el centro */
  selectedSlug: string | null;
  /** El curso próximo que se ve en el centro */
  selectedUpcoming: string | null;
  className?: string;
}

export function CourseCatalogTree({
  courses,
  upcoming,
  holdings,
  selectedSlug,
  selectedUpcoming,
  className,
}: CourseCatalogTreeProps) {
  const noteOf = ({ subject }: CatalogCourse): string => {
    const holding = holdings.get(subject.id);
    if (holding?.course) return text.tree.owned;
    if (holding && holding.units > 0) return text.tree.ownedUnits(holding.units);
    if (subject.offer) return t.billing.price(subject.offer.priceMxn);
    const loose = subject.blocks.some(
      (block) => block.offer !== null || block.lessons.some((lesson) => lesson.offer !== null),
    );
    return loose ? text.tree.loose : text.tree.notForSale;
  };
  const listRef = useRef<HTMLUListElement | null>(null);
  const selected = selectedUpcoming ?? selectedSlug;
  const listed =
    courses.some((course) => course.subject.slug === selectedSlug) ||
    upcoming.some((course) => course.slug === selectedUpcoming);
  // Quien llega por la dirección de un curso que no está entre los primeros lo ve en la fila. Solo se recorre la fila, de
  // lado, así que la página no se mueve. Una vez a la vista ya no se toca, para no pelear con quien la está deslizando
  useLayoutEffect(() => {
    const list = listRef.current;
    const chosen = list?.querySelector('[aria-current="page"]');
    if (!list || !chosen || list.scrollWidth <= list.clientWidth) return;
    const delta = revealDelta(list.getBoundingClientRect(), chosen.getBoundingClientRect(), {
      start: PEEK,
      end: PEEK,
    });
    if (delta !== 0) list.scrollLeft += delta;
  }, [selected, listed]);

  return (
    <ul
      ref={listRef}
      className={cn(
        // relative, para que la nota oculta de cada curso se recorte con la fila y no ensanche la página en el teléfono
        'relative m-0 flex list-none gap-2 p-0 max-xl:-mx-5 max-xl:overflow-x-auto max-xl:px-5 max-xl:py-1 xl:flex-col',
        className,
      )}
    >
      {courses.map((course) => (
        <li key={course.subject.id} data-tree-course className="flex-none xl:flex-auto">
          <TreeItem
            slug={course.subject.slug}
            to={coursePath(course.subject.slug)}
            title={course.subject.title}
            note={noteOf(course)}
            active={course.subject.slug === selectedSlug}
          />
        </li>
      ))}
      {upcoming.map((course) => (
        <li key={course.slug} data-tree-upcoming className="flex-none xl:flex-auto">
          <TreeItem
            slug={course.slug}
            to={upcomingPath(course.slug)}
            title={course.title}
            note={text.tree.soon}
            noteAlways
            active={course.slug === selectedUpcoming}
          />
        </li>
      ))}
    </ul>
  );
}
