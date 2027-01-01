// La tabla de personas, en la tabla de los paneles. El renglón abre la vista rápida. El rol y la comisión se cambian dentro
// de la ficha. Si la base manda el detalle de cada quien, lleva su estado y el nombre de sus cursos. Sin él solo dice cuántos
// son. En el teléfono cada persona es una tarjeta corta con su rol y sus cursos en un renglón
import type { ReactNode } from 'react';
import type { DirectoryRow, PersonCourse, PersonState } from '@/data/admin/people/directoryTypes';
import { panelDataText } from '@/i18n/lanes/panelData';
import { peopleLaneText } from '@/i18n/lanes/people';
import { cn } from '@/ui/cn';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { TABLE_QUERY } from '@/ui/components/result-table';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { SUBJECT_TONE_CLASSES, subjectTone } from '@/ui/tones';
import { RoleChips } from './RoleChips';
import { coursesText, personName, shortDay } from './personText';
import { roleLook } from './roleLook';

const text = peopleLaneText;
const copy = text.table;
const cols = copy.columns;
const more = panelDataText.people;

/** Desde este ancho, el xl de Tailwind, cabe la universidad sin apretar lo demás */
const ROOMY_QUERY = '(min-width: 80rem)';
/** Con el estado y el nombre de los cursos la universidad pide más lugar. Siempre está en la vista rápida y en la ficha */
const WIDEST_QUERY = '(min-width: 96rem)';

const STATE_TONES = {
  active: 'success',
  no_password: 'warning',
  suspended: 'danger',
} as const satisfies Record<PersonState, string>;

const isStaff = (person: DirectoryRow) => person.role === 'admin' || person.role === 'owner';

const coursesShort = (person: DirectoryRow) => {
  const { detail } = person;
  if (isStaff(person) || detail?.allCourses) return copy.allCoursesShort;
  // Lo que importa de un instructor es lo que da
  if (detail && detail.teachesTotal > 0) {
    return `${more.teaches} ${copy.coursesShort(detail.teachesTotal.toLocaleString('es-MX'))}`;
  }
  return person.courses === 0 ? copy.noCoursesShort : copy.coursesShort(coursesText(person));
};

const StateBadge = ({ state }: { state: PersonState }) => (
  <Badge dot variant={STATE_TONES[state]}>
    {more.state[state]}
  </Badge>
);

/** Los primeros por su nombre, cada uno con el tono de su materia, y cuántos más hay */
function NamedCourses({
  label,
  courses,
  total,
  named,
}: {
  label?: string | undefined;
  courses: readonly PersonCourse[];
  total: number;
  named: number;
}) {
  const shown = courses.slice(0, named);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {label ? <span>{label}</span> : null}
      {shown.map((course) => (
        <Badge
          key={course.id}
          title={course.title}
          className={cn(
            'max-w-48 border-transparent',
            SUBJECT_TONE_CLASSES[subjectTone(course.slug)].chip,
          )}
        >
          <span className="truncate">{course.title}</span>
        </Badge>
      ))}
      {total > shown.length ? (
        <span className="whitespace-nowrap">{more.more(total - shown.length)}</span>
      ) : null}
    </span>
  );
}

/** Los cursos de un renglón de la tabla. Sin el detalle de la base, cuántos son */
function CoursesCell({ person, named }: { person: DirectoryRow; named: number }) {
  const { detail } = person;
  if (!detail) {
    return isStaff(person)
      ? coursesText(person)
      : person.courses === 0
        ? copy.noCourses
        : coursesShort(person);
  }
  const teaches = detail.teachesTotal > 0;
  const all = isStaff(person) || detail.allCourses;
  return (
    <span className="flex flex-col items-start gap-1">
      {teaches ? (
        <NamedCourses
          label={more.teaches}
          courses={detail.teaches}
          total={detail.teachesTotal}
          named={named}
        />
      ) : null}
      {all ? (
        <span>{isStaff(person) ? copy.allCourses : copy.allCoursesShort}</span>
      ) : person.courses > 0 ? (
        <NamedCourses
          label={teaches ? more.sees : undefined}
          courses={detail.sees}
          total={person.courses}
          named={named}
        />
      ) : teaches ? null : (
        copy.noCourses
      )}
    </span>
  );
}

export function PeopleTable({
  rows,
  openId,
  onOpen,
  opensDrawer,
  suspended = false,
  toolbar,
  footer,
  empty,
}: {
  rows: readonly DirectoryRow[];
  openId: string | null;
  onOpen: (person: DirectoryRow) => void;
  /** false cuando al tocar se va directo a la ficha, que no es un diálogo */
  opensDrawer: boolean;
  /** La lista es la de suspendidas, y cada renglón lleva su etiqueta */
  suspended?: boolean;
  toolbar: ReactNode;
  footer?: ReactNode;
  empty: ReactNode;
}) {
  const wide = useMediaQuery(TABLE_QUERY);
  const roomy = useMediaQuery(ROOMY_QUERY);
  const widest = useMediaQuery(WIDEST_QUERY);
  // La base manda el detalle de todos o de ninguno
  const detailed = rows.some((person) => person.detail !== undefined);
  const identity = (person: DirectoryRow) => {
    const name = personName(person);
    const email = person.email ?? copy.noEmail;
    return (
      // En el teléfono el botón del nombre se estira sobre toda la tarjeta
      <span className={cn('flex min-w-0 items-center gap-3', !wide && 'relative')}>
        <Avatar name={name} className={cn('size-8 shrink-0 text-xs', roleLook(person.role).tone)} />
        <span className="flex max-w-56 min-w-0 flex-col items-start xl:max-w-72">
          <button
            type="button"
            data-person={person.userId}
            aria-label={copy.open(name)}
            aria-haspopup={opensDrawer ? 'dialog' : undefined}
            onClick={() => {
              onOpen(person);
            }}
            className={cn(
              'min-h-6 cursor-pointer text-left font-semibold break-words text-fg underline-offset-4 hover:text-primary-ink hover:underline',
              !wide && 'after:absolute after:inset-0',
            )}
          >
            {name}
          </button>
          <span title={email} className="max-w-full truncate text-sm font-normal text-fg-muted">
            {email}
          </span>
          {wide ? null : (
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-normal text-fg-muted tabular-nums">
              <RoleChips person={person} suspended={suspended && !person.detail} />
              {/* En lo angosto solo se dice lo que se sale de lo normal */}
              {person.detail && person.detail.state !== 'active' ? (
                <StateBadge state={person.detail.state} />
              ) : null}
              <span>{coursesShort(person)}</span>
            </span>
          )}
        </span>
      </span>
    );
  };

  const university: DataColumn<DirectoryRow> = {
    id: 'university',
    header: cols.university,
    className: 'text-sm',
    cell: (person) => (
      <span title={person.university ?? undefined} className="block max-w-56 truncate">
        {person.university ?? copy.noData}
      </span>
    ),
  };
  const state: DataColumn<DirectoryRow> = {
    id: 'state',
    header: more.column,
    className: 'text-sm',
    cell: (person) => (person.detail ? <StateBadge state={person.detail.state} /> : null),
  };
  // Sin marcar la columna como título en la tabla, DataTable abre tocando el renglón sin meter el botón del nombre en otro
  const columns: readonly DataColumn<DirectoryRow>[] = wide
    ? [
        { id: 'name', header: cols.name, className: 'text-fg', cell: identity },
        ...((detailed ? widest : roomy) ? [university] : []),
        {
          id: 'role',
          header: cols.role,
          className: 'text-sm',
          // Con la columna de estado, la etiqueta de suspendida va ahí y no dos veces
          cell: (person) => <RoleChips person={person} suspended={suspended && !detailed} />,
        },
        {
          id: 'courses',
          header: cols.courses,
          className: 'text-sm tabular-nums',
          cell: (person) => <CoursesCell person={person} named={roomy ? 2 : 1} />,
        },
        {
          id: 'since',
          header: cols.since,
          className: 'text-sm tabular-nums whitespace-nowrap',
          cell: (person) => shortDay(person.createdAt),
        },
        ...(detailed ? [state] : []),
      ]
    : [{ id: 'name', header: cols.name, title: true, cell: identity }];
  return (
    <DataTable
      caption={copy.caption}
      rows={rows}
      rowKey={(person) => person.userId}
      columns={columns}
      selected={openId}
      {...(wide ? { onOpen } : {})}
      toolbar={toolbar}
      footer={footer}
      empty={empty}
    />
  );
}
