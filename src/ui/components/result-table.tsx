// Una lista de renglones con columnas. Desde sm (40rem) se pinta como tabla. En el teléfono cada renglón es una
// tarjeta con pares etiqueta y valor, y sus acciones a la vista debajo, para no obligar a deslizar de lado.
// Sin matchMedia, como en jsdom, se pinta como en el teléfono
import { Fragment, type ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { useMediaQuery } from '@/ui/hooks/use-media-query';

/** El ancho desde el que hay lugar para una tabla, el sm de Tailwind */
export const TABLE_QUERY = '(min-width: 40rem)';
/** El de una tabla con muchas columnas, el md. En medio van los renglones del teléfono, que ahí caben holgados */
export const WIDE_TABLE_QUERY = '(min-width: 48rem)';

export interface ResultColumn<T> {
  id: string;
  /** Casi siempre texto. Un menú lleva el suyo solo para el lector de pantalla */
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** En la tarjeta, esta columna es el título del renglón y va sin etiqueta */
  title?: boolean;
  /** En la tarjeta, esta columna son las acciones y va al pie, sin etiqueta */
  actions?: boolean;
  /** Con actions, en la tarjeta va arriba a la derecha, junto al título. Para un menú o una sola acción corta */
  corner?: boolean;
  align?: 'right';
  className?: string;
}

interface ResultTableProps<T> {
  caption: string;
  rows: readonly T[];
  rowKey: (row: T, index: number) => string;
  columns: readonly ResultColumn<T>[];
  /** Lo que se abre debajo de un renglón, como su formulario de edición. null si ese renglón no tiene nada abierto */
  detail?: (row: T) => ReactNode;
  /** Una línea más marcada bajo el encabezado y al final, para tablas con pocos renglones altos */
  framed?: boolean;
  /** En el teléfono, renglones con una línea entre ellos en lugar de tarjetas. Para una tabla que ya vive en una tarjeta */
  flat?: boolean;
  /** Un renglón que se distingue de los demás, como un total con su línea más marcada */
  rowClassName?: (row: T) => string | undefined;
}

/** Una cifra a la derecha se pega a la columna que sigue, así que lleva más aire. El encabezado y el dato, el mismo */
const gapOf = <T,>(columns: readonly ResultColumn<T>[], index: number) =>
  columns[index]?.align === 'right' && index < columns.length - 1 ? 'pr-8' : 'pr-3';

export function ResultTable<T>({
  caption,
  rows,
  rowKey,
  columns,
  detail,
  framed = false,
  flat = false,
  rowClassName,
}: ResultTableProps<T>) {
  const wide = useMediaQuery(TABLE_QUERY);
  if (!wide) {
    return (
      <ResultCards
        caption={caption}
        rows={rows}
        rowKey={rowKey}
        columns={columns}
        flat={flat}
        {...(detail ? { detail } : {})}
        {...(rowClassName ? { rowClassName } : {})}
      />
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className={cn('w-full text-sm', framed && 'border-b border-line-strong')}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-left text-fg-muted">
            {columns.map((column, at) => (
              <th
                key={column.id}
                scope="col"
                className={cn('py-2', gapOf(columns, at), column.align === 'right' && 'text-right')}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const below = detail?.(row) ?? null;
            return (
              <Fragment key={rowKey(row, index)}>
                <tr
                  className={cn(
                    'border-t border-line',
                    flat ? 'align-middle' : 'align-top',
                    framed && index === 0 && 'border-line-strong',
                    rowClassName?.(row),
                  )}
                >
                  {columns.map((column, at) => (
                    <td
                      key={column.id}
                      className={cn(
                        'py-2',
                        gapOf(columns, at),
                        column.title && 'font-semibold',
                        column.align === 'right' && 'text-right',
                        column.className,
                      )}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
                {below === null ? null : (
                  <tr>
                    <td colSpan={columns.length} className="pt-1 pb-4">
                      {below}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Los mismos renglones en tarjetas, para el teléfono. También los usa DataTable */
export function ResultCards<T>({
  caption,
  rows,
  rowKey,
  columns,
  detail,
  selected,
  flat = false,
  rowClassName,
}: ResultTableProps<T> & {
  /** La llave del renglón que está abierto, que se marca igual que en la tabla */
  selected?: string | null | undefined;
}) {
  const title = columns.find((column) => column.title);
  const corner = title ? columns.filter((column) => column.actions && column.corner) : [];
  const actions = columns.filter((column) => column.actions && !corner.includes(column));
  const pairs = columns.filter((column) => column !== title && !column.actions);
  return (
    <ul
      aria-label={caption}
      className={cn('m-0 flex list-none flex-col p-0', flat ? 'divide-y divide-line' : 'gap-3')}
    >
      {rows.map((row, index) => {
        const key = rowKey(row, index);
        const current = selected === key;
        return (
          <li
            key={key}
            aria-current={current ? 'true' : undefined}
            className={cn(
              'flex flex-col gap-2 text-sm',
              flat ? 'py-3 first:pt-0 last:pb-0' : 'rounded-lg border p-3',
              rowClassName?.(row),
              current
                ? 'border-indicator bg-primary-soft'
                : flat
                  ? 'border-line'
                  : 'border-line bg-surface',
            )}
          >
            {title ? (
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1 font-semibold text-fg">{title.cell(row)}</div>
                {corner.map((column) => (
                  // Lo que se toca mide más que el renglón, así que se sale hacia el borde de la tarjeta. Un texto no,
                  // para que termine donde termina lo demás
                  <div
                    key={column.id}
                    className="-my-2.5 flex shrink-0 items-center has-[svg]:-mr-1.5"
                  >
                    {column.cell(row)}
                  </div>
                ))}
              </div>
            ) : null}
            {pairs.length > 0 ? (
              <dl className="m-0 flex flex-col gap-1">
                {pairs.map((column) => (
                  <div
                    key={column.id}
                    className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3"
                  >
                    <dt className="text-fg-muted">{column.header}</dt>
                    <dd className={cn('m-0 break-words', column.className)}>{column.cell(row)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {actions.map((column) => {
              const content = column.cell(row);
              return content === null || content === false || content === '' ? null : (
                <div key={column.id} className="flex flex-wrap gap-2">
                  {content}
                </div>
              );
            })}
            {detail?.(row) ?? null}
          </li>
        );
      })}
    </ul>
  );
}
