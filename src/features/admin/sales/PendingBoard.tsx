// Por resolver, la primera pestaña de Ventas. A la izquierda las devoluciones que esperan una respuesta y a la derecha los
// cobros que no cuadran y el dinero que falta regresar. Lo que no tiene nada no se pinta
import { useState, type ReactNode } from 'react';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { Button } from '@/ui/components/button';
import { CardTitle } from '@/ui/components/card';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { LoadFailed } from '@/features/store/parts';
import { SECTION_CARD } from '@/features/shared/panels/panelSections';
import { cn } from '@/ui/cn';
import { text as adminText } from '../courseAdminState';
import { IncidentRow } from './IncidentRow';
import { DoneNotice } from './RefundParts';
import { ApprovedRequest, PendingRequest, TransferRequest } from './RefundRequests';
import { groupRefunds } from './refundsApi';
import type { RefundQueue } from './useRefundQueue';
import type { RefundRule } from './useRefundRule';

const text = commerceLaneText.refunds.admin;
const desk = adminText.salesDesk;

/** Lo que falta por resolver de un tipo. Sin nada pendiente no se pinta */
function Group({
  id,
  title,
  hint,
  count,
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  count: number;
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <section aria-labelledby={id} className={cn(SECTION_CARD, 'flex flex-col gap-4')}>
      <div className="flex flex-col gap-1">
        <CardTitle id={id} className="m-0">{`${title} (${String(count)})`}</CardTitle>
        {hint ? <p className="m-0 text-sm text-fg-muted">{hint}</p> : null}
      </div>
      <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">{children}</ul>
    </section>
  );
}

/** Las devoluciones no llegaron. Lo usan Por resolver y Devoluciones */
export function QueueFailed({ queue, forbidden }: { queue: RefundQueue; forbidden: boolean }) {
  return (
    <LoadFailed
      title={text.errorTitle}
      body={forbidden ? text.forbidden : text.errorBody}
      onRetry={queue.retry}
    />
  );
}

export function PendingBoard({
  queue,
  rule,
  onSeeOrders,
}: {
  queue: RefundQueue;
  rule: RefundRule;
  onSeeOrders: () => void;
}) {
  const [done, setDone] = useState<{ text: string; at: number } | null>(null);
  const { state, api, settling } = queue;
  if (state.status === 'loading')
    return (
      <div className={SECTION_CARD}>
        <LoadingState label={text.loading} />
      </div>
    );
  const onDone = (message: string) => {
    setDone((before) => ({ text: message, at: (before?.at ?? 0) + 1 }));
    queue.changed();
  };
  const notice = <DoneNotice done={done} />;
  if (state.status === 'failed')
    return (
      <div className={cn(SECTION_CARD, 'flex flex-col gap-4')}>
        {notice}
        <QueueFailed queue={queue} forbidden={state.forbidden} />
      </div>
    );
  const { pending, approved, transfers } = groupRefunds(state.rows);
  const { incidents } = state;
  const aside = incidents.length + approved.length + transfers.length;
  const shared = { api, locked: settling, onDone };
  return (
    <div className="flex flex-col gap-4" aria-busy={settling}>
      {notice}
      {pending.length + aside === 0 ? (
        <div className={SECTION_CARD}>
          <EmptyState
            title={text.nothingPending}
            description={desk.emptyBody}
            action={
              <Button variant="secondary" onClick={onSeeOrders}>
                {desk.seeOrders}
              </Button>
            }
          />
        </div>
      ) : (
        <div
          className={cn(
            'grid items-start gap-4',
            pending.length > 0 &&
              aside > 0 &&
              'min-[1100px]:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]',
          )}
        >
          <Group id="dev-pendientes" title={text.pendingTitle} count={pending.length}>
            {pending.map((row) => (
              <PendingRequest key={row.requestId} row={row} rule={rule} {...shared} />
            ))}
          </Group>
          {aside > 0 ? (
            <div className="flex min-w-0 flex-col gap-4">
              <Group id="dev-incidentes" title={text.incidentsTitle} count={incidents.length}>
                {incidents.map((incident) => (
                  <IncidentRow key={incident.incidentId} incident={incident} {...shared} />
                ))}
              </Group>
              <Group id="dev-aprobadas" title={text.approvedTitle} count={approved.length}>
                {approved.map((row) => (
                  <ApprovedRequest key={row.requestId} row={row} {...shared} />
                ))}
              </Group>
              <Group
                id="dev-transferencias"
                title={text.transferTitle}
                hint={text.transferHint}
                count={transfers.length}
              >
                {transfers.map((row) => (
                  <TransferRequest key={row.requestId} row={row} {...shared} />
                ))}
              </Group>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
