// La pestaña Compras de Ventas. Las órdenes pagadas de sus cursos por rango de fechas, sin datos del comprador ni del
// pago. El rango y la página viven en Ventas, para que sigan puestos al cambiar de pestaña
import { useState, type SyntheticEvent } from 'react';
import { INSTRUCTOR_PAGE_SIZE, type SaleRow } from '@/data/instructor/instructorApi';
import { formatMxn } from '@/data/admin/courses/money';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { TextField } from '@/ui/components/field';
import { TABLE_QUERY } from '@/ui/components/result-table';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { formatDateTime } from '../../admin/format';
import { Loaded } from '../InstructorShared';
import { PageButtons } from '../StudentsScreen';
import { text, type LoadState } from '../instructorState';

const copy = text.sales;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface SalesRange {
  from: string | null;
  to: string | null;
}

/** Medianoche de ese día en la zona del curso, como la entiende la base. Solo pasa un día bien escrito */
const edge = (day: string): string | null => (DAY.test(day) ? day : null);

/** Qué se vendió. El curso completo no repite su nombre, que ya va en Curso */
const whatOf = (row: SaleRow): string => {
  const kind = copy.kinds[row.kind] ?? row.kind;
  return row.kind === 'subject' || !row.title ? kind : `${kind} · ${row.title}`;
};

const columns: readonly DataColumn<SaleRow>[] = [
  { id: 'date', header: copy.colDate, cell: (row) => formatDateTime(row.paidAt) },
  {
    id: 'what',
    header: copy.colWhat,
    title: true,
    cell: whatOf,
  },
  { id: 'subject', header: copy.colSubject, cell: (row) => row.subjectTitle },
  { id: 'amount', header: copy.colAmount, align: 'right', cell: (row) => formatMxn(row.amountMxn) },
];

export function PurchasesTab({
  state,
  reload,
  applied,
  onApply,
  page,
  onPage,
  framed,
}: {
  state: LoadState<SaleRow[]>;
  reload: () => void;
  applied: SalesRange;
  onApply: (range: SalesRange) => void;
  page: number;
  onPage: (page: number) => void;
  framed: boolean;
}) {
  const [from, setFrom] = useState(applied.from ?? '');
  const [to, setTo] = useState(applied.to ?? '');
  const wide = useMediaQuery(TABLE_QUERY);
  const filtering = from !== '' || to !== '' || applied.from !== null || applied.to !== null;
  const apply = (event: SyntheticEvent) => {
    event.preventDefault();
    onApply({ from: edge(from), to: edge(to) });
  };
  const clear = () => {
    setFrom('');
    setTo('');
    onApply({ from: null, to: null });
  };

  return (
    <div className="flex flex-col gap-3">
      <form className="flex flex-wrap items-end gap-2" onSubmit={apply}>
        <TextField
          type="date"
          className="min-w-0 flex-1 basis-36 sm:flex-none"
          label={copy.fromLabel}
          value={from}
          onChange={(event) => {
            setFrom(event.target.value);
          }}
        />
        <TextField
          type="date"
          className="min-w-0 flex-1 basis-36 sm:flex-none"
          label={copy.toLabel}
          value={to}
          onChange={(event) => {
            setTo(event.target.value);
          }}
        />
        <Button type="submit" variant="secondary" className="min-h-12">
          {copy.filter}
        </Button>
        {filtering ? (
          <Button type="button" variant="ghost" className="min-h-12" onClick={clear}>
            {copy.clear}
          </Button>
        ) : null}
      </form>
      <Loaded state={state} reload={reload} label={copy.listTitle}>
        {(list) => {
          if (list.length === 0 && page === 0) {
            return <p className="m-0 text-sm text-fg-muted">{copy.listEmpty}</p>;
          }
          const full = list.length === INSTRUCTOR_PAGE_SIZE;
          const footer =
            page > 0 || full ? <PageButtons page={page} full={full} onPage={onPage} /> : null;
          return wide ? (
            <DataTable
              className={framed ? '' : 'border-0'}
              caption={copy.listLabel}
              rows={list}
              rowKey={(row, index) => `${row.paidAt}-${String(index)}`}
              columns={columns}
              empty={copy.listEmpty}
              {...(footer ? { footer } : {})}
            />
          ) : (
            <Card framed={framed} className="p-0">
              {list.length === 0 ? (
                <p className="m-0 px-4 py-3 text-sm text-fg-muted">{copy.listEmpty}</p>
              ) : (
                <SaleRows rows={list} />
              )}
              {footer ? (
                <div className="flex justify-end border-t border-line px-4 py-2.5">{footer}</div>
              ) : null}
            </Card>
          );
        }}
      </Loaded>
      <p className="m-0 px-1 text-sm text-fg-muted">{copy.note}</p>
    </div>
  );
}

/** Las compras en el teléfono, cada una en dos líneas con su monto a la derecha */
function SaleRows({ rows }: { rows: readonly SaleRow[] }) {
  return (
    <ul
      aria-label={copy.listLabel}
      className="m-0 flex list-none flex-col divide-y divide-line p-0 text-sm"
    >
      {rows.map((row, index) => (
        <li
          key={`${row.paidAt}-${String(index)}`}
          className="flex items-baseline justify-between gap-3 px-4 py-3"
        >
          <span className="flex min-w-0 flex-col">
            <span className="text-base font-semibold break-words text-fg">{row.subjectTitle}</span>
            <span className="flex flex-wrap gap-x-3 break-words text-fg-muted">
              <span>{whatOf(row)}</span>
              <span>{formatDateTime(row.paidAt)}</span>
            </span>
          </span>
          <strong className="shrink-0 text-base text-fg tabular-nums">
            {formatMxn(row.amountMxn)}
          </strong>
        </li>
      ))}
    </ul>
  );
}
