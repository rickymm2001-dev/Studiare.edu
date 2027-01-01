// La tabla de personas, en la tabla de los paneles. El nombre abre la ficha. El rol y la comisión se cambian dentro de la
// ficha, no desde el renglón
import type { ReactNode } from 'react';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { coursesText, personName, shortDay } from './personText';

const text = peopleLaneText;
const copy = text.table;
const cols = copy.columns;

export function PeopleTable({
  rows,
  openId,
  onOpen,
  toolbar,
  footer,
  empty,
}: {
  rows: readonly DirectoryRow[];
  openId: string | null;
  onOpen: (person: DirectoryRow) => void;
  toolbar: ReactNode;
  footer?: ReactNode;
  empty: ReactNode;
}) {
  const columns: readonly DataColumn<DirectoryRow>[] = [
    {
      id: 'name',
      header: cols.name,
      title: true,
      cell: (person) => {
        const name = personName(person);
        return (
          <span className="flex min-w-0 items-center gap-3">
            <Avatar name={name} className="size-8 shrink-0 text-xs" />
            <span className="flex min-w-0 flex-col items-start">
              <button
                type="button"
                data-person={person.userId}
                aria-label={copy.open(name)}
                aria-haspopup="dialog"
                onClick={() => {
                  onOpen(person);
                }}
                className="min-h-touch cursor-pointer text-left font-semibold break-words text-fg underline-offset-4 hover:text-primary-ink hover:underline sm:min-h-6"
              >
                {name}
              </button>
              <span className="text-sm font-normal break-all text-fg-muted">
                {person.email ?? copy.noEmail}
              </span>
            </span>
          </span>
        );
      },
    },
    {
      id: 'university',
      header: cols.university,
      className: 'text-sm',
      cell: (person) => person.university ?? copy.noData,
    },
    {
      id: 'role',
      header: cols.role,
      className: 'text-sm',
      cell: (person) => (
        <span className="flex flex-wrap items-center gap-1.5">
          {text.roleName(person.role)}
          {person.promoter ? <Badge>{copy.promoter}</Badge> : null}
        </span>
      ),
    },
    {
      id: 'courses',
      header: cols.courses,
      className: 'text-sm tabular-nums',
      cell: (person) =>
        person.role === 'admin' || person.role === 'owner'
          ? coursesText(person)
          : copy.coursesShort(coursesText(person)),
    },
    {
      id: 'since',
      header: cols.since,
      className: 'text-sm tabular-nums whitespace-nowrap',
      cell: (person) => shortDay(person.createdAt),
    },
  ];
  return (
    <DataTable
      caption={copy.caption}
      rows={rows}
      rowKey={(person) => person.userId}
      columns={columns}
      selected={openId}
      toolbar={toolbar}
      footer={footer}
      empty={empty}
    />
  );
}
