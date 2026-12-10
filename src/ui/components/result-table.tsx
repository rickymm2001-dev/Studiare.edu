// Una lista de renglones con columnas. Desde sm (40rem) se pinta como tabla. En el teléfono cada renglón es una
// tarjeta con pares etiqueta y valor, y sus acciones a la vista debajo, para no obligar a deslizar de lado.
// Sin matchMedia, como en jsdom, se pinta como en el teléfono
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { useMediaQuery } from '@/ui/hooks/use-media-query';

/** El ancho desde el que hay lugar para una tabla, el sm de Tailwind */
export const TABLE_QUERY = '(min-width: 40rem)';

export interface ResultColumn<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** En la tarjeta, esta columna es el título del renglón y va sin etiqueta */
  title?: boolean;
  /** En la tarjeta, esta columna son las acciones y va al pie, sin etiqueta */
  actions?: boolean;
  align?: 'right';
  className?: string;
}

export function ResultTable<T>({
  caption,
  rows,
  rowKey,
  columns,
}: {
  caption: string;
  rows: readonly T[];
  rowKey: (row: T, index: number) => string;
  columns: readonly ResultColumn<T>[];
}) {
  const wide = useMediaQuery(TABLE_QUERY);
  if (!wide) return <ResultCards caption={caption} rows={rows} rowKey={rowKey} columns={columns} />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-left text-fg-muted">
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                className={cn('py-2 pr-3', column.align === 'right' && 'text-right')}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={rowKey(row, index)} className="border-t border-line align-top">
              {columns.map((column) => (
                <td
                  key={column.id}
                  className={cn(
                    'py-2 pr-3',
                    column.title && 'font-semibold',
                    column.align === 'right' && 'text-right',
                    column.className,
                  )}
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ResultCards<T>({
  caption,
  rows,
  rowKey,
  columns,
}: {
  caption: string;
  rows: readonly T[];
  rowKey: (row: T, index: number) => string;
  columns: readonly ResultColumn<T>[];
}) {
  const title = columns.find((column) => column.title);
  const actions = columns.filter((column) => column.actions);
  const pairs = columns.filter((column) => column !== title && !column.actions);
  return (
    <ul aria-label={caption} className="m-0 flex list-none flex-col gap-3 p-0">
      {rows.map((row, index) => (
        <li
          key={rowKey(row, index)}
          className="flex flex-col gap-2 rounded-lg border border-line p-3 text-sm"
        >
          {title ? <div className="font-semibold text-fg">{title.cell(row)}</div> : null}
          <dl className="m-0 flex flex-col gap-1">
            {pairs.map((column) => (
              <div key={column.id} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3">
                <dt className="text-fg-muted">{column.header}</dt>
                <dd className={cn('m-0 break-words', column.className)}>{column.cell(row)}</dd>
              </div>
            ))}
          </dl>
          {actions.map((column) => {
            const content = column.cell(row);
            return content === null || content === false || content === '' ? null : (
              <div key={column.id} className="flex flex-wrap gap-2">
                {content}
              </div>
            );
          })}
        </li>
      ))}
    </ul>
  );
}
