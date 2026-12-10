// Mis comisiones (E2), en la pantalla Invitar. Solo se ve si la cuenta es promotor. Muestra lo ganado, lo que llega, lo
// pagado y el saldo, con los movimientos del libro (monto, fecha y estado). Nunca hay nada de quien compró, porque la
// función de la base no lo manda. Si la lectura falla o la cuenta no es promotor, no muestra nada
import { useCallback, useEffect, useState } from 'react';
import {
  fetchMyCommissions,
  MY_COMMISSIONS_PAGE,
  type MyCommissionRow,
  type MyCommissions,
} from '@/data/attribution/myCommissions';
import { formatMxn } from '@/data/admin/courses/money';
import { getCloud } from '@/data/cloud/client';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';

const text = referralsLaneText.commissions;

type Promoter = Extract<MyCommissions, { promoter: true }>;

/** Pide los primeros count renglones. Siempre desde el primero, para que un movimiento nuevo no repita ni salte renglones */
export type LoadMyCommissions = (count: number) => Promise<MyCommissions | null>;

const defaultLoad: LoadMyCommissions = async (count) => {
  const cloud = getCloud();
  return cloud ? fetchMyCommissions(cloud, count) : null;
};

const STATUS_VARIANT = {
  pending: 'warning',
  available: 'success',
  reversed: 'neutral',
  paid: 'success',
} as const;

// La base manda solo el día (AAAA-MM-DD). Se arma con el mediodía de ese día para que la zona del aparato no lo mueva
const dayOf = (day: string): string =>
  new Date(`${day}T12:00:00`).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

function conceptOf(row: MyCommissionRow): string {
  if (row.kind === 'payout') return text.concept.payout;
  if (row.kind === 'reversal') return text.concept.reversal;
  const pct = row.pct === null ? null : `${row.pct.toLocaleString('es-MX')} %`;
  if (row.level === null || pct === null) return text.concept.accrual;
  return text.concept[row.level](pct);
}

export function MyCommissionsCard({ load = defaultLoad }: { load?: LoadMyCommissions }) {
  const [data, setData] = useState<Promoter | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);

  useEffect(() => {
    let stopped = false;
    void load(MY_COMMISSIONS_PAGE).then((result) => {
      if (!stopped && result?.promoter) setData(result);
    });
    return () => {
      stopped = true;
    };
  }, [load]);

  const more = useCallback(async () => {
    setLoadingMore(true);
    setMoreFailed(false);
    // Se vuelve a pedir todo desde el primero con una página más, así no se repite ni se salta un renglón
    const result = await load((data?.rows.length ?? 0) + MY_COMMISSIONS_PAGE);
    setLoadingMore(false);
    if (!result?.promoter) {
      setMoreFailed(true);
      return;
    }
    setData(result);
  }, [load, data]);

  if (!data) return null;
  return (
    <Card aria-labelledby="mis-comisiones">
      <CardHeader>
        <CardTitle as="h2" id="mis-comisiones">
          {text.title}
        </CardTitle>
        <CardDescription>{text.description}</CardDescription>
      </CardHeader>
      {data.active ? null : <p className="mb-3 text-sm text-fg-muted">{text.inactive}</p>}
      <h3 className="sr-only">{text.summaryTitle}</h3>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {(
          [
            [text.available, data.availableMxn],
            [text.pending, data.pendingMxn],
            [text.paid, data.paidMxn],
            [text.balance, data.balanceMxn],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex flex-col gap-1 rounded-md border border-line p-3">
            <dt className="text-fg-muted">{label}</dt>
            <dd className="text-lg font-bold">{formatMxn(value)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-sm text-fg-muted">{text.balanceHint}</p>
      <h3 className="mt-4 font-semibold">{text.historyTitle}</h3>
      {data.rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{text.historyTitle}</caption>
            <thead>
              <tr className="text-left text-fg-muted">
                <th scope="col" className="py-2 pr-3">
                  {text.colDate}
                </th>
                <th scope="col" className="py-2 pr-3">
                  {text.colConcept}
                </th>
                <th scope="col" className="py-2 pr-3">
                  {text.colStatus}
                </th>
                <th scope="col" className="py-2 text-right">
                  {text.colAmount}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, index) => (
                <tr key={String(index)} className="border-t border-line align-top">
                  <td className="py-2 pr-3">{dayOf(row.createdOn)}</td>
                  <td className="py-2 pr-3">
                    {conceptOf(row)}
                    {row.kind === 'accrual' && row.status === 'pending' && row.availableOn ? (
                      <span className="block text-xs text-fg-muted">
                        {text.availableOn(dayOf(row.availableOn))}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2 pr-3">
                    <Badge variant={STATUS_VARIANT[row.status]}>{text.status[row.status]}</Badge>
                  </td>
                  <td className="py-2 text-right font-semibold">{formatMxn(row.amountMxn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.rows.length < data.total ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="secondary" disabled={loadingMore} onClick={() => void more()}>
            {loadingMore ? text.loadingMore : text.more}
          </Button>
          {moreFailed ? (
            <span role="alert" className="text-sm text-danger">
              {text.moreFailed}
            </span>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
