// Devoluciones, una pestaña de Ventas. Todas las solicitudes con su estado, para consultar. Lo que espera algo se resuelve
// en Por resolver (sales/PendingBoard.tsx), y de aquí se llega. Lo propio de aquí es reabrir una rechazada y devolver una
// compra que el alumno no pidió o que está fuera de la regla
import { useState } from 'react';
import type { RefundQueueRow } from '@/data/admin/courseRefundsAdmin';
import { longDate } from '@/features/billing/planState';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextAreaField } from '@/ui/components/field';
import { FilterChip } from '@/ui/components/filter-chip';
import { ResultTable, type ResultColumn } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { Pager } from './CourseAdminShared';
import { text as adminText } from './courseAdminState';
import { middle } from './sales/columns';
import { QueueFailed } from './sales/PendingBoard';
import { ExceptionDrawer } from './sales/RefundException';
import { RefundFactsLine } from './sales/RefundFacts';
import { DoneNotice, Notice, RefundBadges, RefundReason } from './sales/RefundParts';
import {
  actionError,
  groupRefunds,
  money,
  titleOf,
  type CourseRefundsApi,
} from './sales/refundsApi';
import type { RefundQueue } from './sales/useRefundQueue';

const text = commerceLaneText.refunds.admin;
const copy = adminText.salesDesk.refunds;
const orders = adminText.orders;
const PAGE_SIZE = 25;

type Filter = keyof typeof copy.filters;
const FILTERS: readonly Filter[] = ['all', 'owed', 'done', 'rejected'];

const OWED: ReadonlySet<string> = new Set(['approved', 'refunding']);
/** Lo que todavía espera algo de un administrador */
const isOpen = (row: RefundQueueRow) => row.status === 'requested' || OWED.has(row.status);
const MATCHES: Record<Filter, (row: RefundQueueRow) => boolean> = {
  all: () => true,
  owed: (row) => OWED.has(row.status),
  done: (row) => row.status === 'refunded',
  rejected: (row) => row.status === 'rejected',
};

const STATUS_VARIANT: Record<string, 'success' | 'warning' | 'neutral'> = {
  requested: 'warning',
  approved: 'warning',
  refunding: 'warning',
  refunded: 'success',
};

const whoOf = (row: RefundQueueRow) => text.student(row.studentAlias);

const COLUMNS = middle<RefundQueueRow>([
  { id: 'product', header: orders.colProduct, title: true, cell: titleOf },
  {
    id: 'date',
    header: copy.colRequested,
    className: 'whitespace-nowrap',
    cell: (row) => longDate(row.requestedAt),
  },
  {
    id: 'student',
    header: orders.colStudent,
    cell: (row) => (
      <span className="flex min-w-0 flex-col">
        <span>{whoOf(row)}</span>
        {row.studentEmail ? (
          <span className="break-all text-fg-muted">{row.studentEmail}</span>
        ) : null}
      </span>
    ),
  },
  {
    id: 'amount',
    header: copy.colAmount,
    className: 'font-semibold tabular-nums whitespace-nowrap',
    cell: (row) => money(row.chargedMxn),
  },
  {
    id: 'status',
    header: orders.colStatus,
    cell: (row) => (
      <Badge variant={STATUS_VARIANT[row.status] ?? 'neutral'}>
        {orders.detail.refundStatuses[row.status] ?? row.status}
      </Badge>
    ),
  },
]);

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
    <div className="flex flex-col gap-3 rounded-lg bg-muted p-4">
      <RefundBadges row={row} />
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
            className="min-h-touch self-start sm:min-h-9"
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
  const [openId, setOpenId] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [done, setDone] = useState<{ text: string; at: number } | null>(null);
  const { state, api, settling } = queue;
  const onDone = (message: string) => {
    setDone((before) => ({ text: message, at: (before?.at ?? 0) + 1 }));
    setOpenId(null);
    queue.changed();
  };

  const rows = state.status === 'ready' ? state.rows : [];
  const reopenable = new Set(groupRefunds(rows).reopenable.map((row) => row.requestId));
  const shown = rows.filter(MATCHES[filter]);
  const last = Math.max(0, Math.ceil(shown.length / PAGE_SIZE) - 1);
  const at = Math.min(page, last);
  const columns: readonly ResultColumn<RefundQueueRow>[] = [
    ...COLUMNS,
    {
      id: 'actions',
      header: orders.search.colActions,
      actions: true,
      className: 'align-middle',
      cell: (row) => {
        const title = titleOf(row);
        const who = whoOf(row);
        if (isOpen(row))
          return (
            <Button
              variant="tint"
              size="sm"
              className="min-h-touch sm:min-h-9"
              aria-label={copy.solveFor(title, who)}
              onClick={onSolve}
            >
              {copy.solve}
            </Button>
          );
        const open = row.requestId === openId;
        const [label, name] = open
          ? [copy.closeRow, copy.closeRowFor]
          : reopenable.has(row.requestId)
            ? [copy.reopenRow, copy.reopenRowFor]
            : [copy.detail, copy.detailFor];
        return (
          <Button
            variant="ghost"
            size="sm"
            className="min-h-touch border border-line-strong sm:min-h-9"
            aria-expanded={open}
            aria-label={name(title, who)}
            onClick={() => {
              setOpenId(open ? null : row.requestId);
            }}
          >
            {label}
          </Button>
        );
      },
    },
  ];

  return (
    <section
      aria-label={adminText.salesDesk.tabs.refunds}
      aria-busy={settling}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label={copy.filterLabel} className="flex flex-wrap gap-2">
          {FILTERS.map((value) => (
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
                setOpenId(null);
              }}
            >
              {copy.filters[value]}
            </FilterChip>
          ))}
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="min-h-touch sm:min-h-9"
          aria-haspopup="dialog"
          onClick={() => {
            setSearching(true);
          }}
        >
          {text.exceptionTitle}
        </Button>
      </div>
      <DoneNotice done={done} />
      {state.status === 'loading' ? <LoadingState label={text.loading} /> : null}
      {state.status === 'failed' ? <QueueFailed queue={queue} forbidden={state.forbidden} /> : null}
      {state.status === 'ready' && shown.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">
          {filter === 'all' ? copy.empty : copy.emptyFilter}
        </p>
      ) : null}
      {shown.length > 0 ? (
        <ResultTable
          caption={adminText.salesDesk.tabs.refunds}
          rows={shown.slice(at * PAGE_SIZE, (at + 1) * PAGE_SIZE)}
          rowKey={(row) => row.requestId}
          columns={columns}
          detail={(row) =>
            row.requestId === openId ? (
              <RefundDetail
                row={row}
                api={api}
                canReopen={reopenable.has(row.requestId)}
                locked={settling}
                onDone={onDone}
              />
            ) : null
          }
        />
      ) : null}
      <Pager page={at} total={shown.length} pageSize={PAGE_SIZE} onPage={setPage} />
      <ExceptionDrawer
        open={searching}
        api={api}
        onClose={() => {
          setSearching(false);
        }}
        onDone={onDone}
      />
    </section>
  );
}
