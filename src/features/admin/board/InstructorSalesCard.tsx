// Ventas por instructor, del mismo periodo que la gráfica, con lo que se queda la plataforma y lo que cobra cada quien. Se
// pliega con la flecha
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import type { InstructorSales, RoyaltyAmount, SalesRange } from '@/data/admin/sales/types';
import { adminBoardText } from '@/i18n/lanes/adminBoard';
import { cn } from '@/ui/cn';
import { LoadingState } from '@/ui/states/states';
import { FailureNotice } from '../CourseAdminShared';
import { useCourseAdminLoad } from '../courseAdminState';
import { BoardCard } from './BoardCard';
import { balanceText, percentText } from './salesView';

const text = adminBoardText.byInstructor;
/** En el teléfono estas columnas van en un renglón bajo el nombre */
const wideOnly = 'hidden sm:table-cell';

export function InstructorSalesCard({
  range,
  pending,
  load,
  loadSplit,
}: {
  range: SalesRange;
  /** Clases de instructores que esperan aprobación */
  pending: number;
  load: (range: SalesRange) => Promise<CourseAdminResult<InstructorSales[]>>;
  /** Lo que le toca a cada parte de la regalía en el periodo */
  loadSplit: (range: SalesRange) => Promise<CourseAdminResult<RoyaltyAmount[]>>;
}) {
  const [open, setOpen] = useState(true);
  const bodyId = useId();
  const { state, reload } = useCourseAdminLoad(() => load(range), range);
  const split = useCourseAdminLoad(() => loadSplit(range), range);
  const columns = text.columns;
  return (
    <BoardCard
      id="tablero-instructores"
      title={text.title}
      icon="$"
      line={pending > 0 ? text.toReview(pending) : null}
      lineTone={pending > 0 ? 'warning' : 'muted'}
      actions={
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={open ? text.close : text.open}
          onClick={() => {
            setOpen((value) => !value);
          }}
          className="grid size-touch place-items-center rounded-full text-fg-muted hover:bg-muted"
        >
          <ChevronDown
            aria-hidden
            className={cn('size-5 transition-transform', open && 'rotate-180')}
          />
        </button>
      }
    >
      <div id={bodyId} hidden={!open} className="mt-4">
        {/* El periodo lo manda la gráfica de al lado, así que aquí se dice cuál es */}
        <p className="mb-2 text-sm text-fg-muted">
          {text.period(adminBoardText.sales.rangeNames[range])}
        </p>
        {state.status === 'loading' ? <LoadingState /> : null}
        {state.status === 'failed' ? (
          <FailureNotice failure={state.failure} onRetry={reload} />
        ) : null}
        {state.status === 'ready' && state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{text.empty}</p>
        ) : null}
        {state.status === 'ready' && state.value.length > 0 ? (
          <>
            {/* Con muchos instructores se recorre por dentro y la tarjeta no empuja lo demás */}
            <div
              tabIndex={0}
              role="group"
              aria-labelledby="tablero-instructores"
              className="max-h-72 overflow-auto"
            >
              <table className="w-full border-y border-primary text-sm">
                <thead className="bg-panel text-fg-muted">
                  <tr className="border-b border-fg">
                    <th scope="col" className="px-2.5 py-3.5 text-left font-semibold">
                      {columns.instructor}
                    </th>
                    {[
                      { name: columns.students, className: wideOnly },
                      { name: columns.promoter, className: wideOnly },
                      { name: columns.refunds, className: wideOnly },
                      { name: columns.royalty },
                      { name: columns.balance },
                    ].map((column) => (
                      <th
                        key={column.name}
                        scope="col"
                        className={cn('px-2 py-3.5 text-center font-semibold', column.className)}
                      >
                        {column.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {state.value.map((row) => (
                    <tr key={row.instructorId ?? 'ninguno'}>
                      <th scope="row" className="px-2.5 py-2 text-left font-normal text-fg">
                        {row.instructorId === null ? text.noInstructor : (row.name ?? text.noName)}
                        <span className="block text-xs text-fg-muted sm:hidden">
                          {text.short(
                            row.students,
                            percentText(row.promoterPct),
                            percentText(row.refundPct),
                          )}
                        </span>
                      </th>
                      <td className={cn('px-2 py-2 text-center', wideOnly)}>{row.students}</td>
                      <td className={cn('px-2 py-2 text-center', wideOnly)}>
                        {percentText(row.promoterPct)}
                      </td>
                      <td className={cn('px-2 py-2 text-center', wideOnly)}>
                        {percentText(row.refundPct)}
                      </td>
                      <td className="px-2 py-2 text-center whitespace-nowrap">
                        {formatMxn(row.royaltyMxn)}
                      </td>
                      <td
                        className={cn(
                          'px-2 py-2 text-center whitespace-nowrap',
                          row.balanceMxn > 0 && 'text-success',
                          row.balanceMxn < 0 && 'text-danger',
                        )}
                      >
                        {balanceText(row.balanceMxn)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {split.state.status === 'ready' ? (
              <p className="mt-2 text-sm text-fg">
                {split.state.value.length > 0
                  ? text.split(
                      split.state.value.map((part) => `${part.label} ${formatMxn(part.amountMxn)}`),
                    )
                  : text.noRoyalty}
              </p>
            ) : null}
            <p className="mt-2 text-xs text-fg-muted">{text.note}</p>
          </>
        ) : null}
      </div>
    </BoardCard>
  );
}
