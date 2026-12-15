// Un corte abierto. Lo que le tocaba a cada promotor al cierre de ese mes y su pago, solo para leer. El archivo para la
// transferencia lleva el saldo de hoy, que es lo que queda registrado al pagar
import { useEffect, useRef } from 'react';
import type { CommissionsApi } from '@/data/admin/commissions/api';
import type { CommissionCut, PromoterBalance } from '@/data/admin/commissions/commissionsApi';
import { buildTransferCsv } from '@/data/admin/commissions/transferCsv';
import { formatMxn } from '@/data/admin/courses/money';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { monthLabel } from '../commissionMonths';
import { showDate, todayInMerida } from '../courseAdminDates';
import { FailureNotice, Panel } from '../CourseAdminShared';
import { text, useCourseAdminLoad } from '../courseAdminState';
import { downloadTextFile } from '../downloadTextFile';
import { statusTone } from '../tableStyles';
import { nameOf } from './promoterName';

const copy = text.commissions;

export function CutDetail({
  api,
  cut,
  balances,
  promoterId,
}: {
  api: Pick<CommissionsApi, 'listCutLines'>;
  cut: CommissionCut;
  /** Los saldos de hoy, para el archivo de la transferencia */
  balances: readonly PromoterBalance[];
  /** Si se abrió desde un promotor, su renglón va resaltado */
  promoterId: string | null;
}) {
  const lines = useCourseAdminLoad(
    () => api.listCutLines(cut.id),
    `${cut.id}-${cut.status}-${String(cut.paidMxn)}`,
  );
  const box = useRef<HTMLDivElement>(null);
  // Al elegir un corte la vista y el foco pasan al detalle, que si no queda abajo y sin avisar
  useEffect(() => {
    box.current?.focus();
  }, [cut.id, promoterId]);
  const title = copy.linesTitle(monthLabel(cut.month));
  const owed = balances.filter((row) => row.balanceMxn > 0);

  const download = () => {
    const today = todayInMerida();
    const csv = buildTransferCsv(
      owed.map((row) => ({
        name: nameOf(row),
        promoterId: row.promoterId,
        email: row.email ?? '',
        amountMxn: row.balanceMxn,
      })),
      copy.csvHeader,
      copy.csvConcept(today),
    );
    downloadTextFile(copy.csvFile(today), csv, 'text/csv');
  };

  return (
    <div ref={box} tabIndex={-1} className="outline-none">
      <Panel title={title}>
        {lines.state.status === 'loading' ? <LoadingState /> : null}
        {lines.state.status === 'failed' ? (
          <FailureNotice failure={lines.state.failure} onRetry={lines.reload} />
        ) : null}
        {lines.state.status === 'ready' && lines.state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.linesEmpty}</p>
        ) : null}
        {lines.state.status === 'ready' && lines.state.value.length > 0 ? (
          <ResultTable
            caption={title}
            rows={lines.state.value}
            rowKey={(line) => line.promoterId}
            columns={[
              {
                id: 'promoter',
                header: copy.colPromoter,
                title: true,
                cell: (line) => (
                  <span
                    className={cn(
                      line.promoterId === promoterId && 'rounded-sm bg-primary-soft px-1.5 py-0.5',
                    )}
                  >
                    {nameOf(line)}
                  </span>
                ),
              },
              {
                id: 'accrued',
                header: copy.colAccrued,
                cell: (line) => formatMxn(line.accruedMxn),
              },
              {
                id: 'reversed',
                header: copy.colReversed,
                cell: (line) => formatMxn(line.reversedMxn),
              },
              {
                id: 'previous',
                header: copy.colPreviousPaid,
                cell: (line) => formatMxn(line.previousPaidMxn),
              },
              {
                id: 'balance',
                header: copy.colBalance,
                cell: (line) => formatMxn(line.balanceMxn),
              },
              {
                id: 'payable',
                header: copy.colPayable,
                className: 'font-semibold',
                cell: (line) =>
                  line.payableMxn > 0
                    ? formatMxn(line.payableMxn)
                    : line.balanceMxn < 0
                      ? copy.carried
                      : copy.nothingToPay,
              },
              {
                id: 'payment',
                header: copy.colPayment,
                cell: (line) =>
                  line.paidAt ? (
                    <span className={statusTone.ok}>
                      {copy.paidOn(showDate(line.paidAt))}
                      {line.reference ? (
                        <span className="block font-normal text-fg-muted">{line.reference}</span>
                      ) : null}
                    </span>
                  ) : line.payableMxn > 0 ? (
                    <span className={statusTone.off}>
                      {cut.status === 'abandoned' ? copy.movedOn : copy.unpaid}
                    </span>
                  ) : (
                    ''
                  ),
              },
            ]}
          />
        ) : null}
        {owed.length > 0 ? (
          <div className="flex flex-col items-start gap-1">
            <Button variant="secondary" size="sm" onClick={download}>
              {copy.csvButton}
            </Button>
            <p className="text-sm text-fg-muted">{copy.csvHint}</p>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
