// La pestaña Compras de Ventas. Las órdenes pagadas de sus cursos por rango de fechas, sin datos del comprador ni del
// pago. El rango y la página viven en Ventas, para que sigan puestos al cambiar de pestaña
import { useState, type SyntheticEvent } from 'react';
import { INSTRUCTOR_PAGE_SIZE, type SaleRow } from '@/data/instructor/instructorApi';
import { formatMxn } from '@/data/admin/courses/money';
import { Button } from '@/ui/components/button';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { TextField } from '@/ui/components/field';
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

const columns: readonly DataColumn<SaleRow>[] = [
  { id: 'date', header: copy.colDate, cell: (row) => formatDateTime(row.paidAt) },
  {
    id: 'what',
    header: copy.colWhat,
    title: true,
    cell: (row) => `${copy.kinds[row.kind] ?? row.kind}${row.title ? ` · ${row.title}` : ''}`,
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
        <Button type="button" variant="ghost" className="min-h-12" onClick={clear}>
          {copy.clear}
        </Button>
      </form>
      <Loaded state={state} reload={reload} label={copy.listTitle}>
        {(list) =>
          list.length === 0 && page === 0 ? (
            <p className="m-0 text-sm text-fg-muted">{copy.listEmpty}</p>
          ) : (
            <DataTable
              className={framed ? '' : 'border-0'}
              caption={copy.listLabel}
              rows={list}
              rowKey={(row, index) => `${row.paidAt}-${String(index)}`}
              columns={columns}
              empty={copy.listEmpty}
              {...(page > 0 || list.length === INSTRUCTOR_PAGE_SIZE
                ? {
                    footer: (
                      <PageButtons
                        page={page}
                        full={list.length === INSTRUCTOR_PAGE_SIZE}
                        onPage={onPage}
                      />
                    ),
                  }
                : {})}
            />
          )
        }
      </Loaded>
      <p className="m-0 px-1 text-sm text-fg-muted">{copy.note}</p>
    </div>
  );
}
