// La tabla de los paneles. Encabezado gris, líneas finas y renglones compactos en computadora, y en el teléfono una tarjeta
// por renglón, la misma de ResultTable. Las columnas se describen una sola vez. Puede ordenarse por columna y abrir un
// renglón. El orden y la apertura los decide quien la usa, aquí no se guarda nada
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { ResultCards, TABLE_QUERY, type ResultColumn } from './result-table';

export interface DataColumn<T> extends ResultColumn<T> {
  /** El encabezado se vuelve un botón que ordena */
  sortable?: boolean;
}

export interface DataSort {
  column: string;
  direction: 'asc' | 'desc';
}

export function DataTable<T>({
  caption,
  rows,
  rowKey,
  columns,
  sort,
  onSort,
  onOpen,
  selected,
  toolbar,
  footer,
  empty,
  className,
}: {
  /** Qué hay en la tabla, para el lector de pantalla */
  caption: string;
  rows: readonly T[];
  rowKey: (row: T, index: number) => string;
  columns: readonly DataColumn<T>[];
  sort?: DataSort | null;
  onSort?: (sort: DataSort) => void;
  /** Vuelve botón a la columna con title. Con el puntero también se abre tocando cualquier parte del renglón */
  onOpen?: (row: T) => void;
  /** La llave del renglón que está abierto a un lado */
  selected?: string | null;
  /** Filtros o buscador, arriba y dentro de la misma caja */
  toolbar?: ReactNode;
  /** Conteo o páginas, abajo */
  footer?: ReactNode;
  /** Lo que se dice cuando no hay renglones */
  empty: ReactNode;
  className?: string;
}) {
  const wide = useMediaQuery(TABLE_QUERY);
  const shown: readonly DataColumn<T>[] = onOpen
    ? columns.map((column) =>
        column.title
          ? {
              ...column,
              cell: (row: T) => (
                <button
                  type="button"
                  className="cursor-pointer text-left font-semibold text-fg underline-offset-4 hover:underline"
                  onClick={() => {
                    onOpen(row);
                  }}
                >
                  {column.cell(row)}
                </button>
              ),
            }
          : column,
      )
    : columns;

  const openFrom = (event: MouseEvent, row: T) => {
    // Lo que ya se toca dentro del renglón hace lo suyo
    if (
      event.target instanceof Element &&
      event.target.closest('a, button, input, select, label')
    ) {
      return;
    }
    // Quien está seleccionando texto para copiarlo no quiere abrir nada
    if (window.getSelection()?.toString()) return;
    onOpen?.(row);
  };

  return (
    <div
      className={cn(
        'min-w-0',
        wide && 'overflow-hidden rounded-lg border border-line bg-surface',
        className,
      )}
    >
      {toolbar ? (
        <div className={cn('flex flex-wrap items-center gap-2', wide ? 'px-4 py-3' : 'pb-3')}>
          {toolbar}
        </div>
      ) : null}
      {rows.length === 0 ? (
        <div className={cn('py-8 text-center text-fg-muted', wide && 'border-t border-line px-4')}>
          {empty}
        </div>
      ) : wide ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-base">
            <caption className="sr-only">{caption}</caption>
            <thead className="bg-muted text-sm text-fg-muted">
              <tr>
                {shown.map((column) => (
                  <HeaderCell
                    key={column.id}
                    column={column}
                    sort={sort?.column === column.id ? sort.direction : null}
                    {...(onSort ? { onSort } : {})}
                  />
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row, index) => {
                const key = rowKey(row, index);
                const current = selected === key;
                return (
                  <tr
                    key={key}
                    aria-current={current ? 'true' : undefined}
                    onClick={
                      onOpen
                        ? (event) => {
                            openFrom(event, row);
                          }
                        : undefined
                    }
                    className={cn(
                      'transition-colors duration-(--enarm-t-fast)',
                      onOpen && 'cursor-pointer',
                      current ? 'bg-primary-soft' : 'hover:bg-muted/55',
                    )}
                  >
                    {shown.map((column) => (
                      <td
                        key={column.id}
                        className={cn(
                          'h-12 px-4 py-1.5 align-middle',
                          column.title ? 'font-semibold text-fg' : 'text-fg-muted',
                          column.align === 'right' && 'text-right whitespace-nowrap',
                          column.className,
                        )}
                      >
                        {column.cell(row)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <ResultCards
          caption={caption}
          rows={rows}
          rowKey={rowKey}
          columns={shown}
          selected={selected}
        />
      )}
      {footer ? (
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 text-sm text-fg-muted',
            wide ? 'border-t border-line px-4 py-2.5' : 'pt-3',
          )}
        >
          {footer}
        </div>
      ) : null}
    </div>
  );
}

function HeaderCell<T>({
  column,
  sort,
  onSort,
}: {
  column: DataColumn<T>;
  sort: DataSort['direction'] | null;
  onSort?: (sort: DataSort) => void;
}) {
  const right = column.align === 'right';
  const className = cn('h-9 px-4 font-semibold whitespace-nowrap', right && 'text-right');
  if (!column.sortable || !onSort) {
    return (
      <th scope="col" className={className}>
        {column.header}
      </th>
    );
  }
  const Icon = sort === 'asc' ? ArrowUp : sort === 'desc' ? ArrowDown : ArrowUpDown;
  return (
    <th
      scope="col"
      aria-sort={sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : 'none'}
      className={className}
    >
      <button
        type="button"
        onClick={() => {
          onSort({ column: column.id, direction: sort === 'asc' ? 'desc' : 'asc' });
        }}
        className={cn(
          '-mx-2 inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-sm px-2 hover:text-fg',
          sort && 'text-fg',
          right && 'flex-row-reverse',
        )}
      >
        {column.header}
        <Icon aria-hidden className={cn('size-3.5 shrink-0', !sort && 'opacity-60')} />
      </button>
    </th>
  );
}
