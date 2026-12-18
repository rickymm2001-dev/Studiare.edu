// El libro de comisiones, renglón por renglón, para el admin. Cada ganancia, cada reversa y cada pago, del más nuevo al
// más viejo y por páginas. Solo se lee. El libro solo se agrega y ningún renglón se edita ni se borra. Va plegado en
// Promotores y comisiones y se pide hasta que se abre
import { useState } from 'react';
import type { CommissionsApi } from '@/data/admin/commissions/api';
import { COMMISSIONS_PAGE_SIZE } from '@/data/admin/commissions/commissionsApi';
import { formatMxn } from '@/data/admin/courses/money';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { Badge } from '@/ui/components/badge';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { showDate } from '../courseAdminDates';
import { FailureNotice, Pager } from '../CourseAdminShared';
import { useCourseAdminLoad } from '../courseAdminState';
import { ledgerDetail } from './ledgerDetail';
import { nameOf } from './promoterName';

const copy = adminSettingsText.ledger;

const KIND_VARIANT = { accrual: 'success', reversal: 'warning', payout: 'neutral' } as const;

export function CommissionLedger({ api }: { api: Pick<CommissionsApi, 'listLedger'> }) {
  const [page, setPage] = useState(0);
  const ledger = useCourseAdminLoad(() => api.listLedger(page), String(page));
  if (ledger.state.status === 'loading') return <LoadingState />;
  if (ledger.state.status === 'failed') {
    return <FailureNotice failure={ledger.state.failure} onRetry={ledger.reload} />;
  }
  const { rows, total } = ledger.state.value;
  if (rows.length === 0) return <p className="text-sm text-fg-muted">{copy.empty}</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-sm text-fg-muted">{copy.intro}</p>
      <ResultTable
        caption={copy.title}
        rows={rows}
        rowKey={(row) => String(row.id)}
        columns={[
          {
            id: 'date',
            header: copy.colDate,
            className: 'whitespace-nowrap',
            cell: (row) => showDate(row.createdAt),
          },
          { id: 'promoter', header: copy.colPromoter, title: true, cell: (row) => nameOf(row) },
          {
            id: 'kind',
            header: copy.colKind,
            cell: (row) => <Badge variant={KIND_VARIANT[row.kind]}>{copy.kinds[row.kind]}</Badge>,
          },
          {
            id: 'detail',
            header: copy.colDetail,
            cell: (row) =>
              ledgerDetail(row).map((line) => (
                <span key={line} className="block break-words">
                  {line}
                </span>
              )),
          },
          {
            id: 'amount',
            header: copy.colAmount,
            align: 'right',
            className: 'whitespace-nowrap font-semibold',
            cell: (row) => formatMxn(row.amountMxn),
          },
        ]}
      />
      <Pager page={page} total={total} pageSize={COMMISSIONS_PAGE_SIZE} onPage={setPage} />
    </div>
  );
}
