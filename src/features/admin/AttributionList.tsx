// De dónde llegó cada alumno y qué promotor cobra por él (E1). Con qué enlace entró, quién lo invitó y desde cuándo. La
// atribución se escribe una vez al crear la cuenta y no cambia, así que aquí solo se lee
import { listAttribution, type AttributionFailure } from '@/data/attribution/attribution';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { showDay } from './courseAdminDates';
import { useAdminQuery } from './useAdminQuery';

const text = referralsLaneText.admin;

export function AttributionFailed({
  reason,
  onRetry,
}: {
  reason: AttributionFailure;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-col items-start gap-2">
      <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
        {text.failed[reason]}
      </p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {text.retry}
      </Button>
    </div>
  );
}

export function AttributionList({ reloadKey = '' }: { reloadKey?: string }) {
  const attribution = useAdminQuery((cloud) => listAttribution(cloud), reloadKey);
  return (
    <>
      {attribution.state.status === 'loading' ? <LoadingState label={text.loading} /> : null}
      {attribution.state.status === 'failed' ? (
        <AttributionFailed reason={attribution.state.reason} onRetry={attribution.reload} />
      ) : null}
      {attribution.state.status === 'ready' && attribution.state.value.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.attributionEmpty}</p>
      ) : null}
      {attribution.state.status === 'ready' && attribution.state.value.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">{text.attributionTitle}</caption>
            <thead>
              <tr className="border-b border-line-strong text-xs text-fg-muted">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  {text.columns.student}
                </th>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  {text.columns.source}
                </th>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  {text.columns.inviter}
                </th>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  {text.columns.root}
                </th>
                <th scope="col" className="py-2 font-semibold">
                  {text.columns.date}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {attribution.state.value.map((row) => (
                <tr key={row.userId}>
                  <th scope="row" className="py-1.5 pr-3 font-semibold">
                    {row.alias ?? row.email ?? text.noName}
                  </th>
                  <td className="py-1.5 pr-3">
                    {row.source === 'link'
                      ? text.sourceLink
                      : `${text.sourceAlone}${row.reason ? `, ${text.reasons[row.reason] ?? row.reason}` : ''}`}
                  </td>
                  <td className="py-1.5 pr-3">{row.inviterAlias ?? text.nobody}</td>
                  <td className="py-1.5 pr-3">{row.rootAlias ?? text.none}</td>
                  <td className="py-1.5">{showDay(row.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}
