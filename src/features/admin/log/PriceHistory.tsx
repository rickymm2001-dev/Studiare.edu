// El historial de precios de un producto, debajo de su renglón en la bitácora. Solo se lee. Los precios salen de la base,
// ninguno vive en el código
import type { CourseAdminApi } from '@/data/admin/courses/api';
import { formatMxn } from '@/data/admin/courses/money';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { Badge } from '@/ui/components/badge';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { showDate } from '../courseAdminDates';
import { FailureNotice } from '../CourseAdminShared';
import { useCourseAdminLoad } from '../courseAdminState';

const copy = adminSettingsText.prices;

export function PriceHistory({
  productId,
  label,
  load,
}: {
  productId: string;
  label: string;
  load: CourseAdminApi['listPriceHistory'];
}) {
  const history = useCourseAdminLoad(() => load(productId), productId);
  return (
    <section
      aria-label={copy.title(label)}
      className="flex flex-col gap-2 rounded-lg border border-line bg-panel p-3"
    >
      <h4 className="m-0 text-sm font-bold">{copy.title(label)}</h4>
      {history.state.status === 'loading' ? <LoadingState /> : null}
      {history.state.status === 'failed' ? (
        <FailureNotice failure={history.state.failure} onRetry={history.reload} />
      ) : null}
      {history.state.status === 'ready' && history.state.value.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{copy.empty}</p>
      ) : null}
      {history.state.status === 'ready' && history.state.value.length > 0 ? (
        <ResultTable
          caption={copy.title(label)}
          rows={history.state.value}
          rowKey={(price) => price.id}
          columns={[
            {
              id: 'since',
              header: copy.colSince,
              className: 'whitespace-nowrap',
              cell: (price) => showDate(price.validFrom),
            },
            {
              id: 'amount',
              header: copy.colAmount,
              title: true,
              cell: (price) => (
                <span className="flex flex-wrap items-center gap-2">
                  {formatMxn(price.amountMxn)}
                  {price.isCurrent ? <Badge variant="success">{copy.current}</Badge> : null}
                </span>
              ),
            },
            {
              id: 'billing',
              header: copy.colBilling,
              cell: (price) => copy.billing[price.billing],
            },
          ]}
        />
      ) : null}
    </section>
  );
}
