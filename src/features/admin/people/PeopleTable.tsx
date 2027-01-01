// La tabla de personas, en la tabla de los paneles. El renglón abre la vista rápida. El rol y la comisión se cambian dentro
// de la ficha. Si la base manda el detalle de cada quien, lleva su estado y el nombre de sus cursos. Sin él solo dice cuántos
// son. En el teléfono cada persona es una tarjeta corta con su rol y sus cursos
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
import { personName, shortDay } from './personText';
import { roleLook } from './roleLook';

const text = peopleLaneText;
const copy = text.table;
const cols = copy.columns;
const more = panelDataText.people;

/**
 * Desde este ancho, el xl de Tailwind, cabe la universidad sin apretar lo demás. Con el estado cabe Miembro desde, que por
 * debajo cede su lugar para que la tabla no se recorra de lado. También está en la vista rápida y en la ficha
 */
const ROOMY_QUERY = '(min-width: 80rem)';
/** Con el estado y el nombre de los cursos la universidad pide más lugar. Siempre está en la vista rápida y en la ficha */
const WIDEST_QUERY = '(min-width: 96rem)';
/**
 * Dos cursos por su nombre en un solo renglón. Caben desde 90rem y hasta que entra la universidad, porque de ahí en
 * adelante el contenido ya no se ensancha. En los demás anchos va uno y cuántos más, para que ningún renglón crezca
 */
const TWO_NAMED_QUERY = '(min-width: 90rem) and (max-width: 95.99rem)';

const STATE_TONES = {
  active: 'success',
  no_password: 'warning',
  suspended: 'danger',
} as const satisfies Record<PersonState, string>;

const isStaff = (person: DirectoryRow) => person.role === 'admin' || person.role === 'owner';

export const StateBadge = ({ state }: { state: PersonState }) => (
  <Badge dot variant={STATE_TONES[state]}>
    {more.state[state]}
  </Badge>
);

/** Los primeros por su nombre, cada uno con el tono de su materia, y cuántos más hay */
export function NamedCourses({
  label,
  courses,
  total,
  named = courses.length,
  oneLine = false,
  className,
}: {
  label?: string;
  courses: readonly PersonCourse[];
  total: number;
  /** Cuántos van por su nombre. Sin él, todos los que mandó la base */
  named?: number;
  /** En un solo renglón, sin partirse */
  oneLine?: boolean;
  /** El de cada curso, para donde hay más lugar */
  className?: string;
}) {
  const shown = courses.slice(0, named);
  return (
    <span className={cn('flex items-center gap-1.5', !oneLine && 'flex-wrap')}>
      {label ? <span>{label}</span> : null}
      {shown.map((course) => (
        <Badge
          key={course.id}
          title={course.title}
          className={cn(
            // 7.5rem deja leer Biología celular, y con él el renglón cabe en una línea desde 80rem
            'max-w-30 border-transparent',
            SUBJECT_TONE_CLASSES[subjectTone(course.slug)].chip,
            className,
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

/**
 * Los cursos de un renglón. Sin el detalle de la base, cuántos son. De quien da clases solo dice lo que imparte, para que
 * su renglón mida lo mismo que los demás. Lo que puede ver está en la vista rápida y en la ficha
 */
function CoursesCell({
  person,
  named,
  headed = true,
  roomy = true,
  oneLine = false,
}: {
  person: DirectoryRow;
  /** Cuántos van por su nombre */
  named: number;
  /** false si no hay un encabezado arriba que diga que son cursos */
  headed?: boolean;
  /** Los nombres en un solo renglón */
  oneLine?: boolean;
  /** false si el nombre de lo que imparte no cabe junto a las demás columnas. Entonces va el número */
  roomy?: boolean;
}) {
  const { detail } = person;
  const count = (courses: number) => copy.coursesShort(courses.toLocaleString('es-MX'));
  if (isStaff(person)) return headed ? copy.allCourses : copy.allCoursesShort;
  if (detail && detail.teachesTotal > 0) {
    return roomy ? (
      <NamedCourses
        label={more.teaches}
        courses={detail.teaches}
        total={detail.teachesTotal}
        named={1}
        oneLine={oneLine}
      />
    ) : (
      `${more.teaches} ${count(detail.teachesTotal)}`
    );
  }
  if (detail?.allCourses) return copy.allCoursesShort;
  if (person.courses === 0) return headed ? copy.noCourses : copy.noCoursesShort;
  return detail ? (
    <NamedCourses courses={detail.sees} total={person.courses} named={named} oneLine={oneLine} />
  ) : (
    count(person.courses)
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
  const two = useMediaQuery(TWO_NAMED_QUERY);
  // La base manda el detalle de todos o de ninguno
  const detailed = rows.some((person) => person.detail !== undefined);
  const identity = (person: DirectoryRow) => {
    const name = personName(person);
    const email = person.email ?? copy.noEmail;
    return (
      // En el teléfono el botón del nombre se estira sobre toda la tarjeta
      <span className={cn('flex min-w-0 items-center gap-3', !wide && 'relative')}>
        <Avatar name={name} className={cn('size-8 shrink-0 text-xs', roleLook(person.role).tone)} />
        <span
          className={cn(
            'flex max-w-56 min-w-0 flex-col items-start',
            // Con el estado y los cursos por su nombre el correo cede un poco, para que la tabla no se recorra de lado
            detailed ? 'md:max-xl:max-w-48 min-[90rem]:max-[96rem]:max-w-72' : 'xl:max-w-72',
          )}
        >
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
              <span>
                <CoursesCell person={person} named={1} headed={false} />
              </span>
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
  const since: DataColumn<DirectoryRow> = {
    id: 'since',
    header: cols.since,
    className: 'text-sm tabular-nums whitespace-nowrap',
    cell: (person) => shortDay(person.createdAt),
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
        // En lo angosto va antes de los cursos. Si algo llega a recortarse, que no sea si la cuenta está suspendida
        ...(detailed && !roomy ? [state] : []),
        {
          id: 'courses',
          // De un instructor van los que imparte, así que con el detalle no son solo los que puede ver
          header: detailed ? more.courses : cols.courses,
          className: 'text-sm tabular-nums',
          cell: (person) => (
            <CoursesCell person={person} named={two ? 2 : 1} roomy={roomy} oneLine={roomy} />
          ),
        },
        ...(!detailed || roomy ? [since] : []),
        ...(detailed && roomy ? [state] : []),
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
