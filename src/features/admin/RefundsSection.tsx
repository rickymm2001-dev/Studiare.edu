// Devoluciones, una pestaña de Ventas. Todas las solicitudes con su estado, para consultar. Lo que espera algo se resuelve
// en Por resolver (sales/PendingBoard.tsx), y de aquí se llega. Lo propio de aquí es reabrir una rechazada y devolver una
// compra que el alumno no pidió o que está fuera de la regla
import { Undo2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type { RefundQueueRow } from '@/data/admin/courseRefundsAdmin';
import { longDate } from '@/features/billing/planState';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextAreaField } from '@/ui/components/field';
import { FilterChip } from '@/ui/components/filter-chip';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { TABLE_QUERY } from '@/ui/components/result-table';
import { SideDrawer } from '@/ui/components/side-drawer';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { LoadingState } from '@/ui/states/states';
import { Pager } from './CourseAdminShared';
import { showDay } from './courseAdminDates';
import { text as adminText } from './courseAdminState';
import { QueueFailed } from './sales/PendingBoard';
import { ExceptionDrawer } from './sales/RefundException';
import { RefundFactsLine } from './sales/RefundFacts';
import { DoneNotice, Notice, RefundHeader, RefundReason } from './sales/RefundParts';
import {
  actionError,
  groupRefunds,
  refundAmount,
  titleOf,
  type CourseRefundsApi,
} from './sales/refundsApi';
import { PhoneRow, RowOpener, TwoLines } from './sales/RowParts';
import { openerOf, useLeavingDrawer } from './sales/useLeavingDrawer';
import type { RefundQueue } from './sales/useRefundQueue';

const text = commerceLaneText.refunds.admin;
const copy = adminText.salesDesk.refunds;
const orders = adminText.orders;
const PAGE_SIZE = 25;
/** Lo más que entrega admin_course_refund_queue, primero lo que espera algo y luego lo más reciente */
const QUEUE_LIMIT = 200;

type Filter = keyof typeof copy.filters;
const FILTERS: readonly Filter[] = ['all', 'pending', 'owed', 'done', 'rejected', 'void'];

const OWED: ReadonlySet<string> = new Set(['approved', 'refunding']);
/** Lo que todavía espera algo de un administrador */
const isOpen = (row: RefundQueueRow) => row.status === 'requested' || OWED.has(row.status);
const MATCHES: Record<Filter, (row: RefundQueueRow) => boolean> = {
  all: () => true,
  pending: (row) => row.status === 'requested',
  owed: (row) => OWED.has(row.status),
  done: (row) => row.status === 'refunded',
  rejected: (row) => row.status === 'rejected',
  void: (row) => row.status === 'void',
};

const STATUS_VARIANT: Record<string, 'success' | 'warning' | 'neutral'> = {
  requested: 'warning',
  approved: 'warning',
  refunding: 'warning',
  refunded: 'success',
};

const whoOf = (row: RefundQueueRow) => text.student(row.studentAlias);

function Status({ row }: { row: RefundQueueRow }) {
  return (
    <Badge className="self-start" variant={STATUS_VARIANT[row.status] ?? 'neutral'}>
      {orders.detail.refundStatuses[row.status] ?? row.status}
    </Badge>
  );
}

/** Lo que se sabe de una solicitud y, si todavía se puede, la nota para reabrirla */
function RefundDetail({
  row,
  api,
  canReopen,
  locked,
  onDone,
}: {
  row: RefundQueueRow;
  api: CourseRefundsApi;
  canReopen: boolean;
  locked: boolean;
  onDone: (message: string) => void;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reopen = async () => {
    setError(null);
    setBusy(true);
    const problem = actionError(await api.reopen(row.requestId, note.trim()));
    setBusy(false);
    setError(problem);
    if (problem === null) onDone(text.reopenDone);
  };
  return (
    <div className="flex flex-col gap-3">
      <RefundHeader row={row} />
      <Status row={row} />
      <RefundFactsLine row={row} />
      <RefundReason row={row} />
      {row.resolutionNote || row.resolvedAt || row.transferReference || row.stripeRefundId ? (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-sm break-words text-fg-muted">
          {row.resolvedAt ? <li>{copy.resolved(longDate(row.resolvedAt))}</li> : null}
          {row.resolutionNote ? (
            <li>
              {row.status === 'rejected'
                ? text.rejectedNote(row.resolutionNote)
                : `${text.noteLabel}. ${row.resolutionNote}`}
            </li>
          ) : null}
          {row.transferReference ? <li>{copy.reference(row.transferReference)}</li> : null}
          {row.stripeRefundId ? (
            <li className="break-all">{copy.refundId(row.stripeRefundId)}</li>
          ) : null}
        </ul>
      ) : null}
      {canReopen ? (
        <>
          <TextAreaField
            label={text.reopenNoteLabel}
            hint={text.rejectedHint}
            value={note}
            rows={2}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
          <Button
            size="sm"
            className="self-start pointer-coarse:min-h-touch"
            disabled={busy || locked || note.trim().length < 3}
            onClick={() => void reopen()}
          >
            {text.reopen}
          </Button>
        </>
      ) : null}
      <Notice message={error} error />
    </div>
  );
}

export function RefundsSection({
  queue,
  onSolve,
}: {
  queue: RefundQueue;
  /** Lleva a Por resolver */
  onSolve: () => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(0);
  const wide = useMediaQuery(TABLE_QUERY);
  const box = useRef<HTMLDivElement>(null);
  const detail = useLeavingDrawer<RefundQueueRow>();
  const exception = useLeavingDrawer<true>();
  const [done, setDone] = useState<{ text: string; at: number } | null>(null);
  const { state, api, settling } = queue;
  const onDone = (message: string) => {
    setDone((before) => ({ text: message, at: (before?.at ?? 0) + 1 }));
    detail.close();
    queue.changed();
  };

  const rows = state.status === 'ready' ? state.rows : [];
  const reopenable = new Set(groupRefunds(rows).reopenable.map((row) => row.requestId));
  // Sin efecto casi nunca pasa, así que su filtro solo sale cuando hay alguna
  const filters = FILTERS.filter((value) => value !== 'void' || rows.some(MATCHES.void));
  const shown = rows.filter(MATCHES[filter]);
  const last = Math.max(0, Math.ceil(shown.length / PAGE_SIZE) - 1);
  const at = Math.min(page, last);
  const openRow = (row: RefundQueueRow) => {
    // Lo que espera algo se resuelve en Por resolver, no aquí
    if (isOpen(row)) {
      onSolve();
      return;
    }
    const from = openerOf(box.current, row.requestId);
    if (from) detail.open(row, from);
  };
  const opener = (row: RefundQueueRow) => (
    <RowOpener
      id={row.requestId}
      stretched={!wide}
      dialog={!isOpen(row)}
      label={(isOpen(row)
        ? copy.solveFor
        : reopenable.has(row.requestId)
          ? copy.reopenRowFor
          : copy.detailFor)(titleOf(row), whoOf(row))}
      onOpen={() => {
        openRow(row);
      }}
    >
      {titleOf(row)}
    </RowOpener>
  );
  const columns: readonly DataColumn<RefundQueueRow>[] = wide
    ? [
        { id: 'product', header: orders.colProduct, className: 'min-w-36', cell: opener },
        {
          id: 'student',
          header: orders.colStudent,
          cell: (row) => <TwoLines top={whoOf(row)} below={row.studentEmail} />,
        },
        {
          id: 'date',
          header: copy.colRequested,
          className: 'whitespace-nowrap',
          cell: (row) => showDay(row.requestedAt),
        },
        {
          id: 'amount',
          header: copy.colAmount,
          align: 'right',
          className: 'font-semibold text-fg tabular-nums',
          cell: refundAmount,
        },
        {
          id: 'status',
          header: orders.colStatus,
          cell: (row) => (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Status row={row} />
              {isOpen(row) ? (
                <span aria-hidden className="text-sm font-semibold text-primary-ink">
                  {copy.solve}
                </span>
              ) : null}
            </span>
          ),
        },
      ]
    : [
        {
          id: 'product',
          header: orders.colProduct,
          title: true,
          cell: (row) => (
            <PhoneRow
              title={opener(row)}
              amount={refundAmount(row)}
              // La fecha va en su propia línea, porque junto a este estado, que es largo, se cortaba
              meta={
                <>
                  <span className="block truncate">{whoOf(row)}</span>
                  <span className="block truncate">{showDay(row.requestedAt)}</span>
                </>
              }
              status={<Status row={row} />}
            />
          ),
        },
      ];

  return (
    <section
      aria-label={adminText.salesDesk.tabs.refunds}
      aria-busy={settling}
      className="flex flex-col gap-4"
    >
      {rows.length >= QUEUE_LIMIT ? (
        <p className="m-0 text-sm text-fg-muted">{copy.capped(QUEUE_LIMIT)}</p>
      ) : null}
      <DoneNotice done={done} />
      <div ref={box}>
        <DataTable
          caption={adminText.salesDesk.tabs.refunds}
          rows={shown.slice(at * PAGE_SIZE, (at + 1) * PAGE_SIZE)}
          rowKey={(row) => row.requestId}
          columns={columns}
          selected={detail.value?.requestId ?? null}
          {...(wide ? { onOpen: openRow } : {})}
          toolbar={
            <>
              <div role="group" aria-label={copy.filterLabel} className="flex flex-wrap gap-2">
                {filters.map((value) => (
                  <FilterChip
                    key={value}
                    className="pointer-coarse:min-h-touch"
                    pressed={filter === value}
                    {...(state.status === 'ready'
                      ? { count: rows.filter(MATCHES[value]).length.toLocaleString('es-MX') }
                      : {})}
                    onPressedChange={() => {
                      setFilter(value);
                      setPage(0);
                    }}
                  >
                    {copy.filters[value]}
                  </FilterChip>
                ))}
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="ml-auto pointer-coarse:min-h-touch"
                aria-haspopup="dialog"
                onClick={(event) => {
                  exception.open(true, event.currentTarget);
                }}
              >
                {text.exceptionTitle}
              </Button>
            </>
          }
          footer={
            shown.length > PAGE_SIZE ? (
              <Pager page={at} total={shown.length} pageSize={PAGE_SIZE} onPage={setPage} />
            ) : undefined
          }
          empty={
            state.status === 'loading' ? (
              <LoadingState label={text.loading} />
            ) : state.status === 'failed' ? (
              <QueueFailed queue={queue} forbidden={state.forbidden} />
            ) : filter === 'all' ? (
              copy.empty
            ) : (
              copy.emptyFilter
            )
          }
        />
      </div>
      <SideDrawer
        open={detail.value !== null}
        onClose={detail.close}
        onCloseAutoFocus={detail.onCloseAutoFocus}
        icon={Undo2}
        title={orders.detail.refundTitle}
        hint={detail.value ? titleOf(detail.value) : null}
        closeLabel={orders.detail.close}
      >
        {detail.value ? (
          <RefundDetail
            key={detail.value.requestId}
            row={detail.value}
            api={api}
            canReopen={reopenable.has(detail.value.requestId)}
            locked={settling}
            onDone={onDone}
          />
        ) : null}
      </SideDrawer>
      <ExceptionDrawer
        open={exception.value !== null}
        api={api}
        onClose={exception.close}
        onCloseAutoFocus={exception.onCloseAutoFocus}
        onDone={onDone}
      />
    </section>
  );
}
