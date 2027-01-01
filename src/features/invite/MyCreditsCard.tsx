// Mis créditos (E3), en la pantalla Invitar. El saldo que se puede usar, lo que está por llegar, lo primero que vence, para
// qué sirven y, en un cajón, los movimientos. Nunca hay nada de quien compró, porque la función de la base no lo manda. Con los créditos apagados en el
// servidor no muestra nada, y si la lectura falla lo dice y deja reintentar
import { Coins } from 'lucide-react';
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
import { Card, CardTitle } from '@/ui/components/card';
import { ResultTable } from '@/ui/components/result-table';
import { SideDrawer } from '@/ui/components/side-drawer';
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

const stateOf = (result: MyCredits | null): Loaded => {
  if (result === null) return { status: 'failed' };
  return result.enabled ? { status: 'ready', data: result } : { status: 'hidden' };
};

/** Una cifra del saldo. La frase se lee completa y solo el número va grande. Lo que va antes del número no se ve */
function Figure({
  sentence,
  amount,
  testId,
}: {
  sentence: string;
  amount: number;
  testId?: string;
}) {
  const [number = ''] = formatCredits(amount).split(' ');
  const at = sentence.indexOf(number);
  return (
    <p className="m-0 min-w-0 text-base text-fg-muted" data-testid={testId}>
      <span className="sr-only">{sentence.slice(0, at)}</span>
      <b className="block text-6xl font-bold tracking-tight break-words text-fg">{number}</b>
      {sentence.slice(at + number.length)}
    </p>
  );
}

export function MyCreditsCard({
  load = defaultLoad,
  first,
  onLoaded,
}: {
  load?: LoadMyCredits;
  /** Lo que la pantalla ya leyó, para no pedirlo otra vez. null es que esa lectura falló */
  first?: MyCredits | null;
  /** Lo que se leyó después, al reintentar o al pedir más */
  onLoaded?: (result: MyCredits) => void;
}) {
  const [state, setState] = useState<Loaded>(
    first === undefined ? { status: 'loading' } : stateOf(first),
  );
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);

  const given = first !== undefined && tick === 0;
  useEffect(() => {
    if (given) return;
    let stopped = false;
    void load(MY_CREDITS_PAGE).then((result) => {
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
    const result = await load((data?.rows.length ?? 0) + MY_CREDITS_PAGE);
    setLoadingMore(false);
    if (!result?.enabled) {
      setMoreFailed(true);
      return;
    }
    setState({ status: 'ready', data: result });
    onLoaded?.(result);
  }, [load, data, onLoaded]);

  if (state.status === 'failed') {
    return (
      <Card>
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
  const { rules, nextExpiry } = data;
  return (
    <Card aria-labelledby="mis-creditos" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <CardTitle as="h2" id="mis-creditos" className="text-xl">
          {text.title}
        </CardTitle>
        <p className="m-0 text-base text-fg-muted">{text.worth}</p>
      </div>
      <div className="grid grid-cols-2 divide-x divide-line [&>*+*]:pl-5">
        <Figure
          sentence={text.available(formatCredits(data.availableMxn))}
          amount={data.availableMxn}
          testId="credits-available"
        />
        <Figure sentence={text.pending(formatCredits(data.pendingMxn))} amount={data.pendingMxn} />
      </div>
      <div className="flex flex-col gap-1 text-base leading-relaxed">
        {nextExpiry ? (
          <p className="m-0 font-semibold">
            {text.nextExpiry(formatCredits(nextExpiry.amountMxn), dayOf(nextExpiry.on))}
          </p>
        ) : null}
        <p className="m-0 text-fg-muted">
          {text.rules(rules.maxSharePercent, rules.expiresMonths, rules.withCoupon)}
        </p>
      </div>
      {data.rows.length === 0 ? (
        <p className="m-0 mt-auto text-base text-fg-muted">{text.empty}</p>
      ) : (
        <Button
          variant="tint"
          className="mt-auto w-full"
          onClick={() => {
            setOpen(true);
          }}
        >
          <Coins aria-hidden />
          {text.historyTitle}
        </Button>
      )}
      <SideDrawer
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        title={text.historyTitle}
        icon={Coins}
        closeLabel={text.historyClose}
      >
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
      </SideDrawer>
    </Card>
  );
}
