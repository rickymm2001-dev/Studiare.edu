// Mis ventas (D1). Órdenes pagadas de los cursos del instructor, con totales por mes y la lista por rango de
// fechas. Sin datos del comprador ni del pago. Los montos salen de la base, ninguno vive en el código
import { useState, type SyntheticEvent } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { INSTRUCTOR_PAGE_SIZE } from '@/data/instructor/instructorApi';
import { formatMxn } from '@/data/admin/courses/money';
import { monthLabel } from '../admin/commissionMonths';
import { formatDateTime } from '../admin/format';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { Loaded, Panel } from './InstructorShared';
import { PageButtons } from './StudentsScreen';
import { text, useInstructorLoad } from './instructorState';

const copy = text.sales;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Medianoche de ese día en la zona del curso, como la entiende la base. Solo pasa un día bien escrito */
const edge = (day: string): string | null => (DAY.test(day) ? day : null);

export function SalesScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [applied, setApplied] = useState<{ from: string | null; to: string | null }>({
    from: null,
    to: null,
  });
  const [page, setPage] = useState(0);
  const months = useInstructorLoad(() => api.salesByMonth(12), 'months');
  const rows = useInstructorLoad(
    () => api.listSales({ from: applied.from, to: applied.to, page }),
    `sales-${applied.from ?? ''}-${applied.to ?? ''}-${String(page)}`,
  );

  const apply = (event: SyntheticEvent) => {
    event.preventDefault();
    setApplied({ from: edge(from), to: edge(to) });
    setPage(0);
  };
  const clear = () => {
    setFrom('');
    setTo('');
    setApplied({ from: null, to: null });
    setPage(0);
  };

  return (
    <div className="flex flex-col gap-4">
      <Panel title={copy.monthsTitle} description={copy.description}>
        <Loaded state={months.state} reload={months.reload} label={copy.monthsTitle}>
          {(list) =>
            list.length === 0 ? (
              <p className="text-sm text-fg-muted">{copy.monthsEmpty}</p>
            ) : (
              <table aria-label={copy.monthsTitle} className="w-full text-left text-sm">
                <thead>
                  <tr className="text-fg-muted">
                    <th scope="col" className="py-2 pr-3">
                      {copy.colMonth}
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      {copy.colOrders}
                    </th>
                    <th scope="col" className="py-2">
                      {copy.colTotal}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((row) => (
                    <tr key={row.month} className="border-t border-line">
                      <th scope="row" className="py-2 pr-3 font-semibold">
                        {monthLabel(row.month)}
                      </th>
                      <td className="py-2 pr-3">{row.orders}</td>
                      <td className="py-2">{formatMxn(row.totalMxn)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          }
        </Loaded>
        <p className="text-sm text-fg-muted">{copy.note}</p>
      </Panel>
      <Panel title={copy.listTitle}>
        <form className="flex flex-wrap items-end gap-3" onSubmit={apply}>
          <TextField
            type="date"
            label={copy.fromLabel}
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
            }}
          />
          <TextField
            type="date"
            label={copy.toLabel}
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
            }}
          />
          <Button type="submit" variant="secondary">
            {copy.filter}
          </Button>
          <Button type="button" variant="ghost" onClick={clear}>
            {copy.clear}
          </Button>
        </form>
        <Loaded state={rows.state} reload={rows.reload} label={copy.listTitle}>
          {(list) =>
            list.length === 0 && page === 0 ? (
              <p className="text-sm text-fg-muted">{copy.listEmpty}</p>
            ) : (
              <>
                <table aria-label={copy.listLabel} className="w-full text-left text-sm">
                  <thead>
                    <tr className="text-fg-muted">
                      <th scope="col" className="py-2 pr-3">
                        {copy.colDate}
                      </th>
                      <th scope="col" className="py-2 pr-3">
                        {copy.colWhat}
                      </th>
                      <th scope="col" className="py-2 pr-3">
                        {copy.colSubject}
                      </th>
                      <th scope="col" className="py-2">
                        {copy.colAmount}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((row, index) => (
                      <tr key={`${row.paidAt}-${String(index)}`} className="border-t border-line">
                        <td className="py-2 pr-3">{formatDateTime(row.paidAt)}</td>
                        <td className="py-2 pr-3">
                          {copy.kinds[row.kind] ?? row.kind}
                          {row.title ? ` · ${row.title}` : ''}
                        </td>
                        <td className="py-2 pr-3">{row.subjectTitle}</td>
                        <td className="py-2">{formatMxn(row.amountMxn)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <PageButtons
                  page={page}
                  full={list.length === INSTRUCTOR_PAGE_SIZE}
                  onPage={setPage}
                />
              </>
            )
          }
        </Loaded>
      </Panel>
    </div>
  );
}
