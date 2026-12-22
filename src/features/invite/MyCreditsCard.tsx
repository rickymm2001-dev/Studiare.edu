// Mis créditos (E3), en la pantalla Invitar. El saldo que se puede usar, lo que está por llegar, lo primero que vence y los
// movimientos. Nunca hay nada de quien compró, porque la función de la base no lo manda. Con los créditos apagados en el
// servidor no muestra nada, y si la lectura falla lo dice y deja reintentar
import { useCallback, useEffect, useState } from 'react';
import { getCloud } from '@/data/cloud/client';
import {
  fetchMyCredits,
  MY_CREDITS_PAGE,
  type MyCreditRow,
  type MyCredits,
} from '@/data/attribution/myCredits';
import { formatCredits, referralsLaneText } from '@/i18n/lanes/referrals';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { ResultTable } from '@/ui/components/result-table';
import { ErrorState } from '@/ui/states/states';

const text = referralsLaneText.credits;

type Enabled = Extract<MyCredits, { enabled: true }>;

/** Pide los primeros count renglones. Siempre desde el primero, para que un movimiento nuevo no repita ni salte renglones */
export type LoadMyCredits = (count: number) => Promise<MyCredits | null>;

const defaultLoad: LoadMyCredits = async (count) => {
  const cloud = getCloud();
  return cloud ? fetchMyCredits(cloud, count) : { enabled: false };
};

const STATUS_VARIANT = {
  pending: 'warning',
  available: 'success',
  expired: 'neutral',
  reversed: 'neutral',
  used: 'neutral',
  reserved: 'warning',
} as const;

// La base manda solo el día (AAAA-MM-DD). Se arma con el mediodía de ese día para que la zona del aparato no lo mueva
const dayOf = (day: string): string =>
  new Date(`${day}T12:00:00`).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

/** Lo que importa de la fecha de cada renglón. Cuándo llega lo pendiente y cuándo vence lo disponible */
function dateNote(row: MyCreditRow): string | null {
  if (row.status === 'pending' && row.availableOn) return text.availableOn(dayOf(row.availableOn));
  if (row.status === 'available' && row.expiresOn) return text.expiresOn(dayOf(row.expiresOn));
  return null;
}

type Loaded =
  | { status: 'loading' }
  // Los créditos están apagados. No se muestra nada
  | { status: 'hidden' }
  | { status: 'failed' }
  | { status: 'ready'; data: Enabled };

export function MyCreditsCard({ load = defaultLoad }: { load?: LoadMyCredits }) {
  const [state, setState] = useState<Loaded>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);

  useEffect(() => {
    let stopped = false;
    void load(MY_CREDITS_PAGE).then((result) => {
      if (stopped) return;
      if (result === null) setState({ status: 'failed' });
      else setState(result.enabled ? { status: 'ready', data: result } : { status: 'hidden' });
    });
    return () => {
      stopped = true;
    };
  }, [load, tick]);

  const data = state.status === 'ready' ? state.data : null;
  const more = useCallback(async () => {
    setLoadingMore(true);
    setMoreFailed(false);
    const result = await load((data?.rows.length ?? 0) + MY_CREDITS_PAGE);
    setLoadingMore(false);
    if (!result?.enabled) {
      setMoreFailed(true);
      return;
    }
    setState({ status: 'ready', data: result });
  }, [load, data]);

  if (state.status === 'failed') {
    return (
      <ErrorState
        title={text.loadFailedTitle}
        description={text.loadFailedBody}
        onRetry={() => {
          setState({ status: 'loading' });
          setTick((value) => value + 1);
        }}
      />
    );
  }
  if (!data) return null;
  const { rules, nextExpiry } = data;
  return (
    <Card aria-labelledby="mis-creditos">
      <CardHeader>
        <CardTitle as="h2" id="mis-creditos">
          {text.title}
        </CardTitle>
        <CardDescription>
          {text.description(rules.percent, rules.availableAfterDays)}
        </CardDescription>
      </CardHeader>
      <p className="m-0 text-2xl font-bold text-fg" data-testid="credits-available">
        {text.available(formatCredits(data.availableMxn))}
      </p>
      <ul className="mt-1 mb-0 flex list-none flex-col gap-0.5 p-0 text-sm text-fg-muted">
        {data.pendingMxn > 0 ? <li>{text.pending(formatCredits(data.pendingMxn))}</li> : null}
        {nextExpiry ? (
          <li>{text.nextExpiry(formatCredits(nextExpiry.amountMxn), dayOf(nextExpiry.on))}</li>
        ) : null}
        <li>{text.rules(rules.maxSharePercent, rules.expiresMonths, rules.withCoupon)}</li>
      </ul>
      <h3 className="mt-4 font-semibold">{text.historyTitle}</h3>
      {data.rows.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{text.empty}</p>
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
              cell: (row) => {
                const note = dateNote(row);
                return (
                  <>
                    {text.concept[row.kind]}
                    {note ? <span className="block text-xs text-fg-muted">{note}</span> : null}
                  </>
                );
              },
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
              className: 'font-semibold tabular-nums',
              cell: (row) => text.amount(row.amountMxn),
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
