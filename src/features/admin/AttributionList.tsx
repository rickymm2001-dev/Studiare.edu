// De dónde llegó cada alumno y qué promotor cobra por él (E1). Con qué enlace entró, quién lo invitó y desde cuándo. La
// atribución se escribe una vez al crear la cuenta y no cambia, así que aquí solo se lee. La lista llega de 50 en 50,
// de la más reciente a la más antigua. Ver más pide la página que sigue y la suma a lo que ya se ve, y el filtro deja
// solo a los alumnos por los que cobra un promotor
import { useEffect, useRef, useState } from 'react';
import {
  ATTRIBUTION_PAGE_SIZE,
  listAttribution,
  type AttributionFailure,
  type AttributionPage,
  type AttributionResult,
  type AttributionRowView,
} from '@/data/attribution/attribution';
import { loadCloud } from '@/data/cloud/client';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { showDay } from './courseAdminDates';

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

/** Lo que el filtro necesita de cada promotor. Lo da quien ya los leyó para su propia tabla */
export interface AttributionPromoter {
  userId: string;
  alias: string | null;
  email: string | null;
  revokedAt: string | null;
}

type ListState =
  | { status: 'loading' }
  | { status: 'failed'; reason: AttributionFailure }
  | { status: 'ready'; rows: AttributionRowView[]; total: number | null; hasMore: boolean };

async function readPage(root: string, offset: number): Promise<AttributionResult<AttributionPage>> {
  try {
    const cloud = await loadCloud();
    if (!cloud) return { ok: false, reason: 'network' };
    return await listAttribution(cloud, { offset, rootPromoterId: root === '' ? null : root });
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Una página llena dice que puede haber más. Con el total del servidor, se sabe con certeza */
function moreAfter(page: AttributionPage, shown: number): boolean {
  if (page.rows.length < ATTRIBUTION_PAGE_SIZE) return false;
  return page.total === null || shown < page.total;
}

export function AttributionList({
  reloadKey = '',
  promoters = [],
}: {
  reloadKey?: string;
  /** Con promotores sale el filtro. Sin ellos la lista se ve como siempre */
  promoters?: readonly AttributionPromoter[];
}) {
  // El promotor del filtro. Vacío es todos
  const [root, setRoot] = useState('');
  const [state, setState] = useState<ListState>({ status: 'loading' });
  const [more, setMore] = useState<'idle' | 'loading' | AttributionFailure>('idle');
  const [tick, setTick] = useState(0);
  // Cada lectura desde el principio estrena turno. Una página que llega de un turno anterior ya no se usa
  const turn = useRef(0);

  useEffect(() => {
    turn.current += 1;
    const mine = turn.current;
    let stopped = false;
    void readPage(root, 0).then((result) => {
      if (stopped || turn.current !== mine) return;
      setMore('idle');
      setState(
        result.ok
          ? {
              status: 'ready',
              rows: result.value.rows,
              total: result.value.total,
              hasMore: moreAfter(result.value, result.value.rows.length),
            }
          : { status: 'failed', reason: result.reason },
      );
    });
    return () => {
      stopped = true;
    };
  }, [reloadKey, root, tick]);

  const loadMore = () => {
    if (state.status !== 'ready' || more === 'loading') return;
    const mine = turn.current;
    const shown = state;
    setMore('loading');
    void readPage(root, shown.rows.length).then((result) => {
      if (turn.current !== mine) return;
      if (!result.ok) {
        setMore(result.reason);
        return;
      }
      // Si alguien se registró entre una página y otra, la lista se recorre y un renglón puede llegar repetido
      const seen = new Set(shown.rows.map((row) => row.userId));
      const rows = [...shown.rows, ...result.value.rows.filter((row) => !seen.has(row.userId))];
      setMore('idle');
      setState({
        status: 'ready',
        rows,
        total: result.value.total ?? shown.total,
        hasMore: moreAfter(result.value, shown.rows.length + result.value.rows.length),
      });
    });
  };

  const options = [
    { value: '', label: text.filterAll },
    ...promoters.map((row) => {
      const name = row.alias ?? row.email ?? text.noName;
      return { value: row.userId, label: row.revokedAt ? text.filterRevoked(name) : name };
    }),
  ];

  return (
    <>
      {promoters.length > 0 ? (
        <SelectField
          label={text.filterLabel}
          className="sm:max-w-xs"
          value={root}
          options={options}
          onChange={(event) => {
            setState({ status: 'loading' });
            setRoot(event.target.value);
          }}
        />
      ) : null}
      {state.status === 'loading' ? <LoadingState label={text.loading} /> : null}
      {state.status === 'failed' ? (
        <AttributionFailed
          reason={state.reason}
          onRetry={() => {
            setState({ status: 'loading' });
            setTick((value) => value + 1);
          }}
        />
      ) : null}
      {state.status === 'ready' && state.rows.length === 0 ? (
        <p className="text-sm text-fg-muted">
          {root === '' ? text.attributionEmpty : text.attributionEmptyFor}
        </p>
      ) : null}
      {state.status === 'ready' && state.rows.length > 0 ? (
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
              {state.rows.map((row) => (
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
      {state.status === 'ready' && state.rows.length > 0 && state.total !== null ? (
        <p role="status" className="text-sm text-fg-muted">
          {text.shown(state.rows.length, Math.max(state.total, state.rows.length))}
        </p>
      ) : null}
      {state.status === 'ready' && state.hasMore ? (
        <div className="flex flex-col items-start gap-2">
          {more !== 'idle' && more !== 'loading' ? (
            <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
              {text.failed[more]}
            </p>
          ) : null}
          <Button variant="secondary" size="sm" disabled={more === 'loading'} onClick={loadMore}>
            {more === 'loading' ? text.moreLoading : text.more}
          </Button>
        </div>
      ) : null}
    </>
  );
}
