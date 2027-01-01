// Los créditos por invitar de cada alumno (E3), para el admin. Solo se leen. Se ganan y se usan solos, y ningún saldo se
// cambia a mano. Va en un cajón de Pagos y se pide hasta que se abre
import type { CommissionsApi } from '@/data/admin/commissions/api';
import { formatCredits } from '@/i18n/lanes/referrals';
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
      <ul
        aria-label={copy.title}
        className="m-0 flex list-none flex-col divide-y divide-line border-y border-line p-0 text-sm"
      >
        {balances.state.value.map((row) => (
          <li key={row.userId} className="flex items-start justify-between gap-4 py-2.5">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="font-semibold break-words text-fg">{nameOf(row)}</span>
              {row.email ? (
                <span className="text-xs break-all text-fg-muted">{row.email}</span>
              ) : null}
              <dl className="m-0 flex flex-wrap gap-x-4 text-xs text-fg-muted">
                {[
                  { name: copy.colPending, value: row.pendingMxn },
                  { name: copy.colReserved, value: row.reservedMxn },
                  { name: copy.colUsed, value: row.usedMxn },
                ].map((item) => (
                  <div key={item.name} className="flex gap-1">
                    <dt>{item.name}</dt>
                    <dd className="m-0 tabular-nums">{formatCredits(item.value)}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="flex shrink-0 flex-col items-end">
              <span className="text-xs text-fg-muted">{copy.colAvailable}</span>
              <span className="font-semibold text-fg tabular-nums">
                {formatCredits(row.availableMxn)}
              </span>
              {row.netMxn < 0 ? (
                <span className="text-xs text-warning">
                  {copy.debt(formatCredits(-row.netMxn))}
                </span>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <p className="m-0 text-sm text-fg-muted">{copy.note}</p>
    </div>
  );
}
