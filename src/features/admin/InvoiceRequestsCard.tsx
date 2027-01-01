// Solicitudes de factura en Admin, Pagos (B10 del plan del cambio, respuesta 12, 3.3). Ricardo emite
// cada factura en su sistema y aquí la marca emitida, o la rechaza con una nota que el alumno ve en su
// Perfil. Filtro por estado y páginas de 50, para que con más solicitudes no se pierda ninguna. Marcar emitida
// pide confirmar, porque el alumno lo ve en su Perfil. En computadora es una tabla y en el teléfono una lista,
// con las mismas acciones. Esta tarjeta es la de la edición del ENARM. En pregrado van en Ventas, Facturas
// (sales/InvoicesView.tsx), con la misma lógica (sales/useInvoiceDesk.ts)
import { INVOICES_PAGE_SIZE, type AdminInvoiceRequest } from '@/data/cloud/adminBilling';
import { longDate } from '@/features/billing/planState';
import { invoicesText } from '@/i18n/invoices';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { TextField } from '@/ui/components/field';
import { SegmentedControl } from '@/ui/components/segmented';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import { LoadingState } from '@/ui/states/states';
import { AdminQueryFailure } from './AdminQueryFailure';
import { ConfirmPanel, Pager } from './CourseAdminShared';
import {
  INVOICE_FILTERS,
  aliasOf,
  paymentText,
  statusText,
  useInvoiceDesk,
} from './sales/useInvoiceDesk';

const text = invoicesText.admin.invoices;
const confirmText = panelsLaneText.courseAdmin.confirms.invoiceIssued;

/** RFC, razón social, régimen, código postal y uso, uno por línea */
function FiscalData({ request }: { request: AdminInvoiceRequest }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-semibold">{request.legalName}</span>
      <span>{text.rfc(request.rfc)}</span>
      <span className="text-fg-muted">
        {text.regime(request.taxRegime)}. {text.postal(request.postalCode)}.{' '}
        {text.use(request.cfdiUse)}.
      </span>
    </div>
  );
}

interface ActionsProps {
  request: AdminInvoiceRequest;
  busy: boolean;
  rejecting: boolean;
  /** Se pidió marcarla emitida y falta el sí */
  confirming: boolean;
  /** Otra solicitud tiene abierta su confirmación o su rechazo. Una decisión a la vez */
  locked: boolean;
  note: string;
  noteError: string | null;
  onAskIssue: () => void;
  onIssue: () => void;
  onStartReject: () => void;
  onNote: (value: string) => void;
  onReject: () => void;
  onCancel: () => void;
}

function Actions(props: ActionsProps) {
  const { request } = props;
  if (props.rejecting) {
    return (
      <div className="flex flex-col gap-2">
        <TextField
          label={text.rejectNote}
          hint={text.rejectNoteHint}
          value={props.note}
          maxLength={500}
          error={props.noteError}
          onChange={(event) => {
            props.onNote(event.target.value);
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="danger" disabled={props.busy} onClick={props.onReject}>
            {text.rejectConfirm}
          </Button>
          <Button size="sm" variant="secondary" disabled={props.busy} onClick={props.onCancel}>
            {text.cancel}
          </Button>
        </div>
      </div>
    );
  }
  if (props.confirming) {
    return (
      <ConfirmPanel
        tone="primary"
        title={confirmText.title}
        body={confirmText.body(aliasOf(request), request.rfc)}
        confirmLabel={confirmText.confirm}
        busy={props.busy}
        onConfirm={props.onIssue}
        onCancel={props.onCancel}
      />
    );
  }
  const off = props.busy || props.locked;
  return (
    <div className="flex flex-wrap gap-2">
      {request.status !== 'issued' ? (
        <Button size="sm" disabled={off} onClick={props.onAskIssue}>
          {text.markIssued}
        </Button>
      ) : null}
      {request.status !== 'rejected' ? (
        <Button size="sm" variant="secondary" disabled={off} onClick={props.onStartReject}>
          {text.reject}
        </Button>
      ) : null}
    </div>
  );
}

export function InvoiceRequestsCard({ onChanged }: { onChanged?: () => void } = {}) {
  const desk = useInvoiceDesk(onChanged);
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const { state, busy, rejecting, confirming } = desk;

  const actionsFor = (request: AdminInvoiceRequest) => (
    <Actions
      request={request}
      busy={busy}
      rejecting={rejecting?.id === request.id}
      confirming={confirming?.id === request.id}
      locked={
        (confirming !== null && confirming.id !== request.id) ||
        (rejecting !== null && rejecting.id !== request.id)
      }
      note={desk.note}
      noteError={desk.noteError}
      onAskIssue={() => {
        desk.askIssue(request);
      }}
      onIssue={() => {
        void desk.change(request, 'issued');
      }}
      onStartReject={() => {
        desk.askReject(request);
      }}
      onNote={desk.writeNote}
      onReject={() => {
        void desk.change(request, 'rejected');
      }}
      onCancel={desk.cancel}
    />
  );

  const requests = state.status === 'ready' ? state.value.requests : [];
  const total = state.status === 'ready' ? state.value.total : 0;

  return (
    <Card aria-labelledby="facturas-admin-titulo" className="flex flex-col gap-3">
      <CardHeader>
        <CardTitle id="facturas-admin-titulo">{text.title}</CardTitle>
        <CardDescription>{text.description}</CardDescription>
      </CardHeader>
      <SegmentedControl
        label={text.filterLabel}
        value={desk.filter}
        options={INVOICE_FILTERS.map((value) => ({ value, label: text.filters[value] }))}
        onChange={desk.choose}
      />
      <p role="status" className="text-sm text-fg-muted empty:hidden">
        {desk.message}
      </p>
      {state.status === 'loading' ? <LoadingState /> : null}
      {state.status === 'failed' ? (
        <AdminQueryFailure reason={state.reason} onRetry={desk.reload} />
      ) : null}
      {state.status === 'ready' && requests.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.empty}</p>
      ) : null}
      {requests.length > 0 && desktop ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
            <caption className="sr-only">{text.title}</caption>
            <thead>
              <tr className="border-b border-line-strong text-xs text-fg-muted">
                {(
                  ['date', 'student', 'fiscal', 'email', 'payment', 'status', 'actions'] as const
                ).map((column) => (
                  <th key={column} scope="col" className="py-2 pr-3 align-bottom font-semibold">
                    {text.columns[column]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line align-top">
              {requests.map((request) => (
                <tr key={request.id}>
                  <td className="py-2 pr-3">{longDate(request.createdAt)}</td>
                  <th scope="row" className="py-2 pr-3 text-left font-normal">
                    <span className="font-semibold">{aliasOf(request)}</span>
                    {request.accountEmail ? (
                      <span className="block break-all text-fg-muted">{request.accountEmail}</span>
                    ) : null}
                  </th>
                  <td className="py-2 pr-3">
                    <FiscalData request={request} />
                  </td>
                  <td className="py-2 pr-3 break-all">{request.email}</td>
                  <td className="py-2 pr-3">{paymentText(request)}</td>
                  <td className="py-2 pr-3">{statusText(request)}</td>
                  <td className="w-64 py-2">{actionsFor(request)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {requests.length > 0 && !desktop ? (
        <ul
          aria-label={text.title}
          className="flex flex-col divide-y divide-line border-y border-line"
        >
          {requests.map((request) => (
            <li key={request.id} className="flex flex-col gap-2 py-3 text-sm">
              <p>
                <span className="font-semibold">{aliasOf(request)}</span>
                <span className="text-fg-muted">, {longDate(request.createdAt)}</span>
              </p>
              <FiscalData request={request} />
              <p className="break-all">{request.email}</p>
              <p>{paymentText(request)}</p>
              <p>{statusText(request)}</p>
              {actionsFor(request)}
            </li>
          ))}
        </ul>
      ) : null}
      <Pager page={desk.page} total={total} pageSize={INVOICES_PAGE_SIZE} onPage={desk.openPage} />
    </Card>
  );
}
