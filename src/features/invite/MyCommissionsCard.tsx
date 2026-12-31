// Mis comisiones (E2), en la pantalla Invitar. Solo se ve si la cuenta es promotor. Muestra lo ganado, lo que llega, lo
// pagado y el saldo, con los movimientos del libro (monto, fecha y estado). Nunca hay nada de quien compró, porque la
// función de la base no lo manda. Si la cuenta no es promotor no muestra nada, y si la lectura falla lo dice y deja reintentar
import { useCallback, useEffect, useState } from 'react';
import {
  fetchMyCommissions,
  MY_COMMISSIONS_PAGE,
  type MyCommissionRow,
  type MyCommissions,
} from '@/data/attribution/myCommissions';
import { getCloud } from '@/data/cloud/client';
import { t } from '@/i18n/es-MX';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { ResultTable } from '@/ui/components/result-table';
import { cn } from '@/ui/cn';
import { ErrorState } from '@/ui/states/states';

const text = referralsLaneText.commissions;
/** El mismo formato del catálogo, el carrito y el resultado de la compra */
const price = (mxn: number): string => t.billing.price(mxn);

type Promoter = Extract<MyCommissions, { promoter: true }>;

/** Pide los primeros count renglones. Siempre desde el primero, para que un movimiento nuevo no repita ni salte renglones */
export type LoadMyCommissions = (count: number) => Promise<MyCommissions | null>;

const defaultLoad: LoadMyCommissions = async (count) => {
  const cloud = getCloud();
  // Sin la nube no hay nada que leer ni que fallar, y la tarjeta no se muestra
  return cloud ? fetchMyCommissions(cloud, count) : { promoter: false };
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

type Loaded =
  | { status: 'loading' }
  // La cuenta no es promotor. No se muestra nada
  | { status: 'hidden' }
  // La lectura falló. Es distinto de no ser promotor, y se puede reintentar
  | { status: 'failed' }
  | { status: 'ready'; data: Promoter };

const stateOf = (result: MyCommissions | null): Loaded => {
  if (result === null) return { status: 'failed' };
  return result.promoter ? { status: 'ready', data: result } : { status: 'hidden' };
};

export function MyCommissionsCard({
  load = defaultLoad,
  first,
  onLoaded,
  className,
}: {
  load?: LoadMyCommissions;
  /** Lo que la pantalla ya leyó, para no pedirlo otra vez. null es que esa lectura falló */
  first?: MyCommissions | null;
  /** Lo que se leyó al reintentar */
  onLoaded?: (result: MyCommissions) => void;
  className?: string;
}) {
  const [state, setState] = useState<Loaded>(
    first === undefined ? { status: 'loading' } : stateOf(first),
  );
  const [tick, setTick] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);

  const given = first !== undefined && tick === 0;
  useEffect(() => {
    if (given) return;
    let stopped = false;
    void load(MY_COMMISSIONS_PAGE).then((result) => {
      if (stopped) return;
      setState(stateOf(result));
      if (result) onLoaded?.(result);
    });
    return () => {
      stopped = true;
    };
  }, [load, tick, given, onLoaded]);

  const data = state.status === 'ready' ? state.data : null;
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
    setState({ status: 'ready', data: result });
  }, [load, data]);

  if (state.status === 'failed') {
    return (
      <Card className={cn(className)}>
        <ErrorState
          title={text.loadFailedTitle}
          description={text.loadFailedBody}
          onRetry={() => {
            setState({ status: 'loading' });
            setTick((value) => value + 1);
          }}
        />
      </Card>
    );
  }
  if (!data) return null;
  return (
    <Card aria-labelledby="mis-comisiones" className={cn(className)}>
      <CardHeader>
        <CardTitle as="h2" id="mis-comisiones" className="text-xl">
          {text.title}
        </CardTitle>
        <CardDescription>{text.description}</CardDescription>
      </CardHeader>
      {data.active ? null : <p className="mb-3 text-sm text-fg-muted">{text.inactive}</p>}
      <h3 className="sr-only">{text.summaryTitle}</h3>
      <p className="text-5xl font-bold tracking-tight text-fg">
        {text.toCollect(price(data.balanceMxn))}
      </p>
      <p className="mt-1 text-sm text-fg-muted">{text.balanceHint}</p>
      <dl className="mt-4 grid grid-cols-3 divide-x divide-line text-sm [&>*+*]:pl-4">
        {(
          [
            [text.available, data.availableMxn],
            [text.pending, data.pendingMxn],
            [text.paid, data.paidMxn],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5 pr-3">
            <dt className="text-sm text-fg-muted">{label}</dt>
            <dd className="m-0 text-xl font-semibold break-words">{price(value)}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-4 font-semibold">{text.historyTitle}</h3>
      {data.rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.empty}</p>
      ) : (
        <ResultTable
          caption={text.historyTitle}
          rows={data.rows}
          rowKey={(_row, index) => String(index)}
          columns={[
            { id: 'date', header: text.colDate, title: true, cell: (row) => dayOf(row.createdOn) },
            {
              id: 'concept',
              header: text.colConcept,
              cell: (row) => (
                <>
                  {conceptOf(row)}
                  {row.kind === 'accrual' && row.status === 'pending' && row.availableOn ? (
                    <span className="block text-xs text-fg-muted">
                      {text.availableOn(dayOf(row.availableOn))}
                    </span>
                  ) : null}
                </>
              ),
            },
            {
              id: 'status',
              header: text.colStatus,
              cell: (row) => (
                <Badge variant={STATUS_VARIANT[row.status]}>{text.status[row.status]}</Badge>
              ),
            },
            {
              id: 'amount',
              header: text.colAmount,
              align: 'right',
              className: 'font-semibold',
              cell: (row) => price(row.amountMxn),
            },
          ]}
        />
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
