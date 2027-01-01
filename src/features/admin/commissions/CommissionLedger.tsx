// El libro de comisiones, renglón por renglón, para el admin. Cada ganancia, cada reversa y cada pago, del más nuevo al
// más viejo y por páginas. Solo se lee. El libro solo se agrega y ningún renglón se edita ni se borra. Va en un
// cajón de Pagos y se pide hasta que se abre
import { useState } from 'react';
import type { CommissionsApi } from '@/data/admin/commissions/api';
import { COMMISSIONS_PAGE_SIZE } from '@/data/admin/commissions/commissionsApi';
import { formatMxn } from '@/data/admin/courses/money';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { Badge } from '@/ui/components/badge';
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
      <ul
        aria-label={copy.title}
        className="m-0 flex list-none flex-col divide-y divide-line border-y border-line p-0 text-sm"
      >
        {rows.map((row) => (
          <li key={row.id} className="flex items-start justify-between gap-4 py-2.5">
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="min-w-0 font-semibold break-words text-fg">{nameOf(row)}</span>
                <Badge variant={KIND_VARIANT[row.kind]}>{copy.kinds[row.kind]}</Badge>
              </div>
              <span className="text-fg-muted">{showDate(row.createdAt)}</span>
              {ledgerDetail(row).map((line) => (
                <span key={line} className="break-words text-fg-muted">
                  {line}
                </span>
              ))}
            </div>
            <span className="shrink-0 font-semibold text-fg tabular-nums">
              {formatMxn(row.amountMxn)}
            </span>
          </li>
        ))}
      </ul>
      <Pager page={page} total={total} pageSize={COMMISSIONS_PAGE_SIZE} onPage={setPage} />
    </div>
  );
}
