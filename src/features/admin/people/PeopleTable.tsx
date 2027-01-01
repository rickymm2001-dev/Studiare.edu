// La tabla de personas, en la tabla de los paneles. El renglón abre la vista rápida. El rol y la comisión se cambian dentro
// de la ficha. En el teléfono cada persona es una tarjeta corta con su rol y sus cursos en un renglón
import type { ReactNode } from 'react';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import { peopleLaneText } from '@/i18n/lanes/people';
import { cn } from '@/ui/cn';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { TABLE_QUERY } from '@/ui/components/result-table';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { coursesText, personName, shortDay } from './personText';

const text = peopleLaneText;
const copy = text.table;
const cols = copy.columns;

/** Desde este ancho, el xl de Tailwind, cabe la universidad sin apretar lo demás */
const ROOMY_QUERY = '(min-width: 80rem)';

const roleAndBadge = (person: DirectoryRow) => (
  <span className="flex flex-wrap items-center gap-1.5">
    {text.roleName(person.role)}
    {person.promoter ? <Badge>{copy.promoter}</Badge> : null}
  </span>
);

const coursesShort = (person: DirectoryRow) =>
  person.role === 'admin' || person.role === 'owner'
    ? copy.allCoursesShort
    : copy.coursesShort(coursesText(person));

export function PeopleTable({
  rows,
  openId,
  onOpen,
  opensDrawer,
  toolbar,
  footer,
  empty,
}: {
  rows: readonly DirectoryRow[];
  openId: string | null;
  onOpen: (person: DirectoryRow) => void;
  /** false cuando al tocar se va directo a la ficha, que no es un diálogo */
  opensDrawer: boolean;
  toolbar: ReactNode;
  footer?: ReactNode;
  empty: ReactNode;
}) {
  const wide = useMediaQuery(TABLE_QUERY);
  const roomy = useMediaQuery(ROOMY_QUERY);
  const identity = (person: DirectoryRow) => {
    const name = personName(person);
    const email = person.email ?? copy.noEmail;
    return (
      // En el teléfono el botón del nombre se estira sobre toda la tarjeta
      <span className={cn('flex min-w-0 items-center gap-3', !wide && 'relative')}>
        <Avatar name={name} className="size-8 shrink-0 text-xs" />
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
            <span className="flex flex-wrap items-center gap-x-1.5 text-sm font-normal text-fg-muted tabular-nums">
              {roleAndBadge(person)}
              <span aria-hidden>·</span>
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
  // Sin marcar la columna como título en la tabla, DataTable abre tocando el renglón sin meter el botón del nombre en otro
  const columns: readonly DataColumn<DirectoryRow>[] = wide
    ? [
        { id: 'name', header: cols.name, className: 'text-fg', cell: identity },
        ...(roomy ? [university] : []),
        { id: 'role', header: cols.role, className: 'text-sm', cell: roleAndBadge },
        {
          id: 'courses',
          header: cols.courses,
          className: 'text-sm tabular-nums',
          cell: (person) =>
            person.role === 'admin' || person.role === 'owner'
              ? coursesText(person)
              : coursesShort(person),
        },
        {
          id: 'since',
          header: cols.since,
          className: 'text-sm tabular-nums whitespace-nowrap',
          cell: (person) => shortDay(person.createdAt),
        },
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
