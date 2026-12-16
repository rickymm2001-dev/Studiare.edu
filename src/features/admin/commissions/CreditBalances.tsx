// Los créditos por invitar de cada alumno (E3), para el admin. Solo se leen. Se ganan y se usan solos, y ningún saldo se
// cambia a mano. Va plegado en Promotores y comisiones y se pide hasta que se abre
import type { CommissionsApi } from '@/data/admin/commissions/api';
import { formatCredits } from '@/i18n/lanes/referrals';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { FailureNotice } from '../CourseAdminShared';
import { text, useCourseAdminLoad } from '../courseAdminState';
import { nameOf } from './promoterName';

const copy = text.commissions.credits;

export function CreditBalances({ api }: { api: Pick<CommissionsApi, 'listCreditBalances'> }) {
  const balances = useCourseAdminLoad(() => api.listCreditBalances(), 'credits');
  if (balances.state.status === 'loading') return <LoadingState />;
  if (balances.state.status === 'failed') {
    return <FailureNotice failure={balances.state.failure} onRetry={balances.reload} />;
  }
  if (balances.state.value.length === 0) {
    return <p className="text-sm text-fg-muted">{copy.empty}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <ResultTable
        caption={copy.title}
        rows={balances.state.value}
        rowKey={(row) => row.userId}
        columns={[
          {
            id: 'student',
            header: copy.colStudent,
            title: true,
            cell: (row) => (
              <>
                {nameOf(row)}
                {row.email ? (
                  <span className="block text-xs font-normal break-all text-fg-muted">
                    {row.email}
                  </span>
                ) : null}
              </>
            ),
          },
          {
            id: 'available',
            header: copy.colAvailable,
            cell: (row) => (
              <>
                {formatCredits(row.availableMxn)}
                {row.netMxn < 0 ? (
                  <span className="block text-xs text-warning">
                    {copy.debt(formatCredits(-row.netMxn))}
                  </span>
                ) : null}
              </>
            ),
          },
          { id: 'pending', header: copy.colPending, cell: (row) => formatCredits(row.pendingMxn) },
          {
            id: 'reserved',
            header: copy.colReserved,
            cell: (row) => formatCredits(row.reservedMxn),
          },
          { id: 'used', header: copy.colUsed, cell: (row) => formatCredits(row.usedMxn) },
        ]}
      />
      <p className="m-0 text-sm text-fg-muted">{copy.note}</p>
    </div>
  );
}
