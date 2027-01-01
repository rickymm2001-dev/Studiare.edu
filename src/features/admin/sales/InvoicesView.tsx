// Facturas, una pestaña de Ventas. Cada factura se emite en el sistema de siempre y aquí se marca emitida, o se rechaza con
// una nota que el alumno ve en su Perfil. Las dos piden confirmar
import { Ellipsis, X } from 'lucide-react';
import {
  INVOICES_PAGE_SIZE,
  type AdminInvoiceRequest,
  type InvoiceStatus,
} from '@/data/cloud/adminBilling';
import { longDate } from '@/features/billing/planState';
import { t } from '@/i18n/es-MX';
import { invoicesText } from '@/i18n/invoices';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { TextAreaField } from '@/ui/components/field';
import { Menu, MenuItem } from '@/ui/components/menu';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { FilterChip } from '@/ui/components/filter-chip';
import { LoadingState } from '@/ui/states/states';
import { AdminQueryFailure } from '../AdminQueryFailure';
import { ActionNote, Pager } from '../CourseAdminShared';
import { text as adminText } from '../courseAdminState';
import { INVOICE_FILTERS, aliasOf, useInvoiceDesk } from './useInvoiceDesk';

const text = invoicesText.admin.invoices;
const confirmText = adminText.confirms.invoiceIssued;
const copy = adminText.salesDesk.invoices;

const STATUS_VARIANT: Record<InvoiceStatus, 'success' | 'warning' | 'neutral'> = {
  pending: 'warning',
  issued: 'success',
  rejected: 'neutral',
};

const COLUMNS: readonly DataColumn<AdminInvoiceRequest>[] = [
  {
    id: 'student',
    header: text.columns.student,
    title: true,
    cell: (request) => (
      <span className="flex min-w-0 flex-col">
        <span>{aliasOf(request)}</span>
        {request.accountEmail ? (
          <span className="font-normal break-words text-fg-muted">{request.accountEmail}</span>
        ) : null}
        {request.email !== request.accountEmail ? (
          <span className="font-normal break-words text-fg-muted">
            {copy.sendTo(request.email)}
          </span>
        ) : null}
      </span>
    ),
  },
  {
    id: 'date',
    header: text.columns.date,
    cell: (request) => longDate(request.createdAt),
  },
  {
    id: 'fiscal',
    header: text.columns.fiscal,
    cell: (request) => (
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">{request.legalName}</span>
        <span>{text.rfc(request.rfc)}</span>
        <span className="text-fg-muted">
          {text.regime(request.taxRegime)}. {text.postal(request.postalCode)}.{' '}
          {text.use(request.cfdiUse)}.
        </span>
      </span>
    ),
  },
  {
    id: 'payment',
    header: text.columns.payment,
    align: 'right',
    className: 'tabular-nums',
    cell: (request) =>
      request.amountMxn === null ? (
        <span className="text-fg-muted">{text.noPayment}</span>
      ) : (
        <span className="flex flex-col">
          <span className="font-semibold">{t.billing.price(request.amountMxn)}</span>
          <span className="text-fg-muted">
            {copy.on(longDate(request.paidAt ?? request.createdAt))}
          </span>
        </span>
      ),
  },
  {
    id: 'status',
    header: text.columns.status,
    cell: (request) => (
      <span className="flex flex-col items-start gap-1">
        <Badge variant={STATUS_VARIANT[request.status]}>{text.statuses[request.status]}</Badge>
        {request.status === 'issued' && request.issuedAt ? (
          <span className="text-fg-muted">{longDate(request.issuedAt)}</span>
        ) : null}
        {request.status === 'rejected' && request.adminNote ? (
          <span className="break-words text-fg-muted">{request.adminNote}</span>
        ) : null}
      </span>
    ),
  },
];

export function InvoicesView({ onChanged }: { onChanged?: () => void }) {
  const desk = useInvoiceDesk(onChanged);
  const { state, busy, confirming, rejecting } = desk;
  const requests = state.status === 'ready' ? state.value.requests : [];
  const total = state.status === 'ready' ? state.value.total : 0;
  const columns: readonly DataColumn<AdminInvoiceRequest>[] = [
    ...COLUMNS,
    {
      id: 'actions',
      header: text.columns.actions,
      actions: true,
      cell: (request) => (
        <span className="flex items-center justify-end gap-1">
          {request.status !== 'issued' ? (
            <Button
              variant="tint"
              size="sm"
              className="pointer-coarse:min-h-touch"
              disabled={busy}
              onClick={() => {
                desk.askIssue(request);
              }}
            >
              {text.markIssued}
            </Button>
          ) : null}
          {request.status !== 'rejected' ? (
            <Menu
              trigger={
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9 pointer-coarse:size-touch"
                  aria-label={copy.moreFor(aliasOf(request))}
                  disabled={busy}
                >
                  <Ellipsis aria-hidden />
                </Button>
              }
            >
              <MenuItem
                danger
                onSelect={() => {
                  desk.askReject(request);
                }}
              >
                <X aria-hidden />
                {text.reject}
              </MenuItem>
            </Menu>
          ) : null}
        </span>
      ),
    },
  ];
  return (
    <section aria-label={text.title} className="flex flex-col gap-4">
      <ActionNote
        note={
          desk.message === '' || rejecting !== null
            ? null
            : { kind: desk.failed ? 'error' : 'ok', text: desk.message }
        }
      />
      <DataTable
        caption={text.title}
        rows={requests}
        rowKey={(request) => request.id}
        columns={columns}
        toolbar={
          <>
            <div role="group" aria-label={text.filterLabel} className="flex flex-wrap gap-2">
              {INVOICE_FILTERS.map((value) => (
                <FilterChip
                  key={value}
                  className="pointer-coarse:min-h-touch"
                  pressed={desk.filter === value}
                  // El servidor solo cuenta las del filtro puesto
                  {...(desk.filter === value && state.status === 'ready'
                    ? { count: total.toLocaleString('es-MX') }
                    : {})}
                  onPressedChange={() => {
                    desk.choose(value);
                  }}
                >
                  {text.filters[value]}
                </FilterChip>
              ))}
            </div>
            <p className="m-0 text-sm text-fg-muted sm:ml-auto">{text.description}</p>
          </>
        }
        footer={
          total > INVOICES_PAGE_SIZE ? (
            <Pager
              page={desk.page}
              total={total}
              pageSize={INVOICES_PAGE_SIZE}
              onPage={desk.openPage}
            />
          ) : undefined
        }
        empty={
          state.status === 'loading' ? (
            <LoadingState />
          ) : state.status === 'failed' ? (
            <AdminQueryFailure reason={state.reason} onRetry={desk.reload} />
          ) : (
            text.empty
          )
        }
      />
      <ConfirmDialog
        open={confirming !== null}
        title={confirmText.title}
        body={confirming ? confirmText.body(aliasOf(confirming), confirming.rfc) : ''}
        confirmLabel={confirmText.confirm}
        cancelLabel={text.cancel}
        busy={busy}
        onConfirm={() => {
          if (confirming) void desk.change(confirming, 'issued');
        }}
        onCancel={desk.cancel}
      />
      <ConfirmDialog
        open={rejecting !== null}
        danger
        title={copy.rejectTitle}
        body={rejecting ? copy.rejectBody(aliasOf(rejecting)) : ''}
        confirmLabel={text.rejectConfirm}
        cancelLabel={text.cancel}
        busy={busy}
        onConfirm={() => {
          if (rejecting) void desk.change(rejecting, 'rejected');
        }}
        onCancel={desk.cancel}
      >
        <TextAreaField
          label={text.rejectNote}
          hint={text.rejectNoteHint}
          value={desk.note}
          rows={2}
          maxLength={500}
          error={desk.noteError}
          onChange={(event) => {
            desk.writeNote(event.target.value);
          }}
        />
        {desk.failed && desk.message !== '' ? (
          <p role="alert" className="m-0 text-sm text-danger">
            {desk.message}
          </p>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
