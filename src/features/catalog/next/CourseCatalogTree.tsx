// El temario en árbol de la columna izquierda del catálogo (lámina 18). Cada curso lleva su isotipo y su título, debajo
// Ver todas las unidades con su número, que despliega las unidades, y cada unidad despliega sus clases. Los triángulos
// son botones con aria-expanded. El título de la unidad y cada clase llevan a la ficha del curso, abierta en esa
// unidad. Un curso próximo sale al final con Próximamente. En computadora los renglones van apretados como en la
// lámina, y en el teléfono crecen a 44 px para tocarse con el dedo
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { coursePath } from '@/features/store/paths';
import { waitlistPath } from '@/features/waitlist/waitlistPath';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { cn } from '@/ui/cn';
import { CourseCatalogMark } from './CourseCatalogMark';
import {
  defaultOpenNodes,
  lessonsNodeId,
  unitsNodeId,
  type CatalogCourse,
} from './CourseCatalogModel';

const text = courseCatalogLaneText.tree;

/** Renglón del árbol. 12.4 px con 15 px de alto en computadora, como en la lámina */
const row =
  'flex items-center text-left text-[0.875rem] leading-5 tracking-[-0.0175rem] text-fg max-lg:min-h-11 lg:items-baseline lg:text-[0.775rem] lg:leading-[0.9375rem]';
const link = 'rounded-xs text-fg no-underline hover:text-heading hover:underline';
const title =
  'm-0 flex items-start gap-[0.54rem] text-[0.875rem] leading-[1.0625rem] font-bold tracking-[-0.0175rem] text-fg';

/** El triángulo de la lámina. Apunta a la derecha y, abierto, hacia abajo */
function Caret({ open = false }: { open?: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 5 5"
      className={cn('mr-[0.1875rem] size-[0.3125rem] flex-none fill-current', open && 'rotate-90')}
    >
      <path d="M0.5 0 4.5 2.5 0.5 5z" />
    </svg>
  );
}

/** Los puntos que llevan la vista del título a su número, como en la lámina */
function Leader() {
  return (
    <span
      aria-hidden
      data-leader
      className="mx-[0.3em] min-w-3 flex-1 overflow-hidden whitespace-nowrap after:content-['……………………………………………………………………']"
    />
  );
}

export interface CourseCatalogTreeProps {
  courses: readonly CatalogCourse[];
  upcoming: readonly UpcomingCourse[];
  /** La búsqueda, para que nazcan abiertas las ramas donde está lo que se buscó */
  query: string;
  className?: string;
}

export function CourseCatalogTree({ courses, upcoming, query, className }: CourseCatalogTreeProps) {
  const baseId = useId();
  const defaults = useMemo(() => defaultOpenNodes(courses, query), [courses, query]);
  // Solo se guarda lo que el alumno abrió o cerró a mano. Lo demás sigue a la búsqueda
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const isOpen = (node: string) => toggled[node] ?? defaults.has(node);
  const toggle = (node: string) => {
    setToggled((previous) => ({ ...previous, [node]: !(previous[node] ?? defaults.has(node)) }));
  };

  return (
    <ul className={cn('m-0 flex list-none flex-col gap-[0.7rem] p-0', className)}>
      {courses.map(({ subject, units }) => {
        const unitsNode = unitsNodeId(subject.id);
        const unitsOpen = isOpen(unitsNode);
        const unitsId = `${baseId}${unitsNode}`;
        return (
          <li key={subject.id} data-tree-course>
            <h3 className={title}>
              <CourseCatalogMark />
              <Link to={coursePath(subject.slug)} className={cn(link, 'min-w-0')}>
                {subject.title}
              </Link>
            </h3>
            <button
              type="button"
              aria-expanded={unitsOpen}
              aria-controls={unitsId}
              aria-label={text.unitsOf(subject.title, units)}
              className={cn(
                row,
                'mt-[0.55rem] ml-[1.64rem] w-[calc(100%-1.64rem)] cursor-pointer rounded-xs hover:text-heading max-lg:mt-0',
              )}
              onClick={() => {
                toggle(unitsNode);
              }}
            >
              <Caret open={unitsOpen} />
              <span>{text.seeUnits}</span> <Leader />
              <span className="whitespace-nowrap tabular-nums">{text.unitCount(units)}</span>
            </button>
            <ul
              id={unitsId}
              hidden={!unitsOpen}
              aria-label={text.unitsListOf(subject.title)}
              className="m-0 mt-[0.19rem] ml-[2.34rem] list-none p-0 max-lg:mt-0"
            >
              {subject.blocks.map((unit) => {
                const lessonsNode = lessonsNodeId(unit.id);
                const lessonsOpen = isOpen(lessonsNode);
                const lessonsId = `${baseId}${lessonsNode}`;
                const unitTo = coursePath(subject.slug, unit.slug);
                return (
                  <li key={unit.id} data-tree-unit>
                    <div className={row}>
                      {unit.lessons.length > 0 ? (
                        <button
                          type="button"
                          aria-expanded={lessonsOpen}
                          aria-controls={lessonsId}
                          aria-label={text.lessonsOf(unit.title)}
                          className="relative flex cursor-pointer items-center rounded-xs hover:text-heading before:absolute before:-inset-x-1.5 before:inset-y-0 before:content-[''] max-lg:min-h-11 max-lg:self-stretch max-lg:pr-2 lg:items-baseline"
                          onClick={() => {
                            toggle(lessonsNode);
                          }}
                        >
                          <Caret open={lessonsOpen} />
                        </button>
                      ) : (
                        <Caret />
                      )}
                      <Link
                        to={unitTo}
                        className={cn(link, 'flex min-w-0 flex-1 flex-wrap items-baseline')}
                      >
                        {/* Un título largo toma el renglón entero y su número baja al siguiente */}
                        <span className="max-w-full min-w-0 [overflow-wrap:anywhere]">
                          {unit.title}
                        </span>{' '}
                        <Leader />
                        <span className="whitespace-nowrap tabular-nums">
                          {text.lessonCount(unit.lessons.length)}
                        </span>
                      </Link>
                    </div>
                    {unit.lessons.length > 0 ? (
                      <ul
                        id={lessonsId}
                        hidden={!lessonsOpen}
                        aria-label={text.lessonsListOf(unit.title)}
                        className="m-0 mt-1 ml-[0.475rem] list-none p-0 max-lg:mt-0"
                      >
                        {unit.lessons.map((lesson) => (
                          <li key={lesson.id} data-tree-lesson>
                            <Link to={unitTo} className={cn(row, link, 'lg:leading-[0.927rem]')}>
                              <Caret />
                              <span className="min-w-0 [overflow-wrap:anywhere]">
                                {lesson.title}
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
      {upcoming.map((course) => (
        <li key={course.slug} data-tree-upcoming>
          <h3 className={title}>
            <CourseCatalogMark />
            <Link to={waitlistPath(course.slug)} className={cn(link, 'min-w-0')}>
              {course.title}
            </Link>
          </h3>
          <p className={cn(row, 'm-0 mt-[0.55rem] ml-[1.64rem] max-lg:mt-0 max-lg:min-h-0')}>
            <Caret />
            {text.soon}
          </p>
        </li>
      ))}
    </ul>
  );
}
