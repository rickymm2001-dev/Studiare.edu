// Facturas, una pestaña de Ventas. Cada factura se emite en el sistema de siempre y aquí se marca emitida, o se rechaza con
// una nota que el alumno ve en su Perfil. Las dos piden confirmar
import { INVOICES_PAGE_SIZE, type AdminInvoiceRequest } from '@/data/cloud/adminBilling';
import { longDate } from '@/features/billing/planState';
import { invoicesText } from '@/i18n/invoices';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { TextAreaField } from '@/ui/components/field';
import { ResultTable, type ResultColumn } from '@/ui/components/result-table';
import { SegmentedControl } from '@/ui/components/segmented';
import { LoadingState } from '@/ui/states/states';
import { AdminQueryFailure } from '../AdminQueryFailure';
import { ActionNote, Pager } from '../CourseAdminShared';
import { text as adminText } from '../courseAdminState';
import { middle } from './columns';
import {
  INVOICE_FILTERS,
  aliasOf,
  paymentText,
  statusText,
  useInvoiceDesk,
} from './useInvoiceDesk';

const text = invoicesText.admin.invoices;
const confirmText = adminText.confirms.invoiceIssued;
const copy = adminText.salesDesk.invoices;

const COLUMNS = middle<AdminInvoiceRequest>([
  {
    id: 'student',
    header: text.columns.student,
    title: true,
    cell: (request) => (
      <span className="flex min-w-0 flex-col">
        <span>{aliasOf(request)}</span>
        {request.accountEmail ? (
          <span className="font-normal break-all text-fg-muted">{request.accountEmail}</span>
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
    id: 'email',
    header: text.columns.email,
    className: 'break-all',
    cell: (request) => request.email,
  },
  { id: 'payment', header: text.columns.payment, cell: paymentText },
  { id: 'status', header: text.columns.status, cell: statusText },
]);

export function InvoicesView({ onChanged }: { onChanged?: () => void }) {
  const desk = useInvoiceDesk(onChanged);
  const { state, busy, confirming, rejecting } = desk;
  const requests = state.status === 'ready' ? state.value.requests : [];
  const total = state.status === 'ready' ? state.value.total : 0;
  const columns: readonly ResultColumn<AdminInvoiceRequest>[] = [
    ...COLUMNS,
    {
      id: 'actions',
      header: text.columns.actions,
      actions: true,
      className: 'align-middle',
      cell: (request) => (
        <span className="flex flex-wrap gap-2">
          {request.status !== 'issued' ? (
            <Button
              variant="tint"
              size="sm"
              className="min-h-touch sm:min-h-9"
              disabled={busy}
              onClick={() => {
                desk.askIssue(request);
              }}
            >
              {text.markIssued}
            </Button>
          ) : null}
          {request.status !== 'rejected' ? (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-touch sm:min-h-9"
              disabled={busy}
              onClick={() => {
                desk.askReject(request);
              }}
            >
              {text.reject}
            </Button>
          ) : null}
        </span>
      ),
    },
  ];
  return (
    <section aria-label={text.title} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <SegmentedControl
          label={text.filterLabel}
          value={desk.filter}
          options={INVOICE_FILTERS.map((value) => ({ value, label: text.filters[value] }))}
          onChange={desk.choose}
        />
        <p className="m-0 text-sm text-fg-muted">{text.description}</p>
      </div>
      <ActionNote
        note={
          desk.message === '' || rejecting !== null
            ? null
            : { kind: desk.failed ? 'error' : 'ok', text: desk.message }
        }
      />
      {state.status === 'loading' ? <LoadingState /> : null}
      {state.status === 'failed' ? (
        <AdminQueryFailure reason={state.reason} onRetry={desk.reload} />
      ) : null}
      {state.status === 'ready' && requests.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{text.empty}</p>
      ) : null}
      {requests.length > 0 ? (
        <ResultTable
          caption={text.title}
          rows={requests}
          rowKey={(request) => request.id}
          columns={columns}
        />
      ) : null}
      <Pager page={desk.page} total={total} pageSize={INVOICES_PAGE_SIZE} onPage={desk.openPage} />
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
