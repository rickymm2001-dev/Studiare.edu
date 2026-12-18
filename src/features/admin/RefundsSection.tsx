// Devoluciones de cursos (B2), dentro del panel Ventas. Arriba solo lo que falta por resolver, con lo visto, las descargas y
// los días, aprobar y rechazar, devolver el dinero, transferencias pendientes y cobros por revisar. Lo que no tiene nada no
// se muestra. Las rechazadas y la devolución fuera de regla van plegadas al final. Aprobar no quita ningún acceso. Lo quita
// la confirmación del reembolso (o registrar la transferencia), por una sola vía. Las funciones de la base revisan el rol y
// el dispositivo activo
import { useCallback, useState, type ReactNode } from 'react';
import { loadCloud } from '@/data/cloud/client';
import {
  completeRefundTransfer,
  divertRefundToTransfer,
  reopenRefund,
  dismissMoneyIncident,
  findCourseOrders,
  loadMoneyIncidents,
  loadRefundQueue,
  openRefundException,
  resolveRefund,
  sendCourseRefund,
  type AdminRefundResult,
  type FoundOrder,
  type MoneyIncident,
  type RefundQueueRow,
  type SendRefundResult,
} from '@/data/admin/courseRefundsAdmin';
import { longDate } from '@/features/billing/planState';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { TextAreaField, TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { LoadFailed } from '@/features/store/parts';
import { ConfirmPanel } from './CourseAdminShared';
import { useLoaded } from '@/features/store/useLoaded';

const text = commerceLaneText.refunds.admin;
const dismissText = panelsLaneText.courseAdmin.confirms.dismissCharge;
const money = (value: number) =>
  value.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

export interface CourseRefundsApi {
  loadQueue: () => Promise<AdminRefundResult<RefundQueueRow[]>>;
  loadIncidents: () => Promise<AdminRefundResult<MoneyIncident[]>>;
  resolve: (
    requestId: string,
    decision: 'approve' | 'reject',
    note: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
  send: (target: { requestId: string } | { incidentId: number }) => Promise<SendRefundResult>;
  completeTransfer: (
    requestId: string,
    reference: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
  reopen: (
    requestId: string,
    note: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
  divert: (
    requestId: string,
    note: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
  dismiss: (
    incidentId: number,
    note: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
  find: (email: string) => Promise<AdminRefundResult<FoundOrder[]>>;
  openException: (
    orderId: string,
    note: string,
  ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>;
}

const failed = { ok: false, reason: 'failed' } as const;

/** Busca una clave que viene de la base en un mapa de textos. Si no está, regresa la clave tal cual */
function pick<T>(
  map: Readonly<Record<string, T>>,
  key: string,
  read?: (entry: T) => string,
): string {
  const entry = Object.hasOwn(map, key) ? map[key] : undefined;
  if (entry === undefined) return key;
  return read ? read(entry) : String(entry);
}

/** La API real. Cada llamada baja el cliente de la nube si todavía no está */
const defaultApi: CourseRefundsApi = {
  loadQueue: async () => {
    const cloud = await loadCloud();
    return cloud ? loadRefundQueue(cloud) : failed;
  },
  loadIncidents: async () => {
    const cloud = await loadCloud();
    return cloud ? loadMoneyIncidents(cloud) : failed;
  },
  resolve: async (requestId, decision, note) => {
    const cloud = await loadCloud();
    return cloud ? resolveRefund(cloud, requestId, decision, note) : failed;
  },
  send: async (target) => {
    const cloud = await loadCloud();
    return cloud ? sendCourseRefund(cloud, target) : failed;
  },
  completeTransfer: async (requestId, reference) => {
    const cloud = await loadCloud();
    return cloud ? completeRefundTransfer(cloud, requestId, reference) : failed;
  },
  reopen: async (requestId, note) => {
    const cloud = await loadCloud();
    return cloud ? reopenRefund(cloud, requestId, note) : failed;
  },
  divert: async (requestId, note) => {
    const cloud = await loadCloud();
    return cloud ? divertRefundToTransfer(cloud, requestId, note) : failed;
  },
  dismiss: async (incidentId, note) => {
    const cloud = await loadCloud();
    return cloud ? dismissMoneyIncident(cloud, incidentId, note) : failed;
  },
  find: async (email) => {
    const cloud = await loadCloud();
    return cloud ? findCourseOrders(cloud, email) : failed;
  },
  openException: async (orderId, note) => {
    const cloud = await loadCloud();
    return cloud ? openRefundException(cloud, orderId, note) : failed;
  },
};

type Failures = typeof text.failures;
const failureText = (reason: string): string =>
  reason in text.failures ? text.failures[reason as keyof Failures] : text.failures.failed;

/** Lo que dijo la acción, ya en texto. null si salió bien */
function actionError(result: AdminRefundResult<{ ok: boolean; reason?: string }>): string | null {
  if (!result.ok) return failureText(result.reason);
  if (!result.value.ok) return failureText(result.value.reason ?? 'failed');
  return null;
}

function Notice({ message, error }: { message: string | null; error: boolean }) {
  if (!message) return null;
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={error ? 'text-sm text-danger' : 'text-sm text-fg'}
    >
      {message}
    </p>
  );
}

function RequestFacts({ row }: { row: RefundQueueRow }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-fg">{row.title ?? commerceLaneText.refunds.untitled}</p>
        <span className="text-sm text-fg-muted">{money(row.chargedMxn)}</span>
        {row.isException ? <Badge variant="warning">{text.badgeException}</Badge> : null}
        {row.manualReview ? <Badge variant="warning">{text.badgeManual}</Badge> : null}
        {row.stale ? <Badge variant="danger">{text.badgeStale}</Badge> : null}
        {row.status === 'requested' && row.currentEligible === false ? (
          <Badge variant="danger">{text.badgeNoLongerEligible}</Badge>
        ) : null}
      </div>
      <p className="text-sm text-fg-muted">
        {text.student(row.studentAlias)}
        {row.studentEmail ? `, ${row.studentEmail}` : ''}
      </p>
      <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm text-fg-muted">
        {row.daysSincePaid === null ? null : <li>{text.days(row.daysSincePaid)}</li>}
        <li>
          {row.watchedPercentAtRequest === null
            ? text.watchedUnknown
            : text.watched(row.watchedPercentAtRequest)}
        </li>
        <li>{text.files(row.filesDownloaded)}</li>
        {row.method ? (
          <li>
            {text.method(
              pick(commerceLaneText.purchase.methods, row.method, (entry) => entry.label),
            )}
          </li>
        ) : null}
      </ul>
      {row.reviewReasons.length > 0 ? (
        <ul className="m-0 list-disc pl-5 text-sm text-fg-muted">
          {row.reviewReasons.map((reason) => (
            <li key={reason}>{pick(text.reviewReasons, reason)}</li>
          ))}
        </ul>
      ) : null}
      <p className="text-sm text-fg">{text.reasonOfStudent(row.requestReason)}</p>
    </div>
  );
}

function PendingRequest({
  row,
  api,
  onChanged,
}: {
  row: RefundQueueRow;
  api: CourseRefundsApi;
  onChanged: (message: string) => void;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const needsNote = row.isException || row.manualReview;
  const title = row.title ?? commerceLaneText.refunds.untitled;
  const student = text.student(row.studentAlias);
  const decide = async (decision: 'approve' | 'reject') => {
    if ((decision === 'reject' || needsNote) && note.trim().length < 3) {
      setIsError(true);
      setMessage(text.noteRequired);
      return;
    }
    setBusy(true);
    const result = await api.resolve(row.requestId, decision, note.trim());
    setBusy(false);
    const error = actionError(result);
    const done = decision === 'approve' ? text.approveDone : text.rejectDone;
    setIsError(error !== null);
    setMessage(error ?? done);
    if (!error) onChanged(done);
  };
  return (
    <li>
      <Card framed lift={false} className="flex flex-col gap-3 p-4">
        <RequestFacts row={row} />
        <TextAreaField
          label={text.noteLabel}
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
          }}
          hint={needsNote ? text.noteRequired : undefined}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy}
            aria-label={text.approveFor(title, student)}
            onClick={() => void decide('approve')}
          >
            {text.approve}
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            aria-label={text.rejectFor(title, student)}
            onClick={() => void decide('reject')}
          >
            {text.reject}
          </Button>
        </div>
        <Notice message={message} error={isError} />
      </Card>
    </li>
  );
}

function ApprovedRequest({
  row,
  api,
  onChanged,
}: {
  row: RefundQueueRow;
  api: CourseRefundsApi;
  onChanged: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [divertNote, setDivertNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  // Solo si Stripe ya falló al menos una vez y no hay un reembolso vivo guardado
  const canDivert = row.status === 'approved' && row.attempts >= 1 && row.stripeRefundId === null;
  const divert = async () => {
    setBusy(true);
    const result = await api.divert(row.requestId, divertNote.trim());
    setBusy(false);
    const error = actionError(result);
    setIsError(error !== null);
    setMessage(error ?? text.divertDone);
    if (!error) onChanged(text.divertDone);
  };
  const send = async () => {
    setBusy(true);
    const result = await api.send({ requestId: row.requestId });
    setBusy(false);
    setConfirming(false);
    if (result.ok) {
      setIsError(false);
      setMessage(text.sendDone[result.status]);
      onChanged(text.sendDone[result.status]);
    } else {
      setIsError(true);
      setMessage(failureText(result.reason));
    }
  };
  return (
    <li>
      <Card framed lift={false} className="flex flex-col gap-3 p-4">
        <RequestFacts row={row} />
        {confirming ? (
          <ConfirmPanel
            title={text.confirmRefundTitle}
            body={text.confirmRefundBody(money(row.chargedMxn), text.student(row.studentAlias))}
            confirmLabel={text.confirmRefundYes}
            busy={busy}
            onConfirm={() => void send()}
            onCancel={() => {
              setConfirming(false);
            }}
          />
        ) : (
          <Button
            className="self-start"
            disabled={busy}
            onClick={() => {
              setConfirming(true);
            }}
          >
            {text.sendRefund}
          </Button>
        )}
        {canDivert ? (
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <TextAreaField
              label={text.divertNoteLabel}
              value={divertNote}
              onChange={(event) => {
                setDivertNote(event.target.value);
              }}
              hint={text.divertHint}
            />
            <Button
              variant="secondary"
              className="self-start"
              disabled={busy || divertNote.trim().length < 3}
              onClick={() => void divert()}
            >
              {text.divert}
            </Button>
          </div>
        ) : null}
        <Notice message={message} error={isError} />
      </Card>
    </li>
  );
}

function TransferRequest({
  row,
  api,
  onChanged,
}: {
  row: RefundQueueRow;
  api: CourseRefundsApi;
  onChanged: (message: string) => void;
}) {
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const register = async () => {
    setBusy(true);
    const result = await api.completeTransfer(row.requestId, reference.trim());
    setBusy(false);
    const error = actionError(result);
    setMessage(error ?? text.transferDone);
    if (!error) onChanged(text.transferDone);
  };
  return (
    <li>
      <Card framed lift={false} className="flex flex-col gap-3 p-4">
        <RequestFacts row={row} />
        <TextField
          label={text.referenceLabel}
          value={reference}
          onChange={(event) => {
            setReference(event.target.value);
          }}
        />
        <Button
          className="self-start"
          disabled={busy || reference.trim().length < 3}
          onClick={() => void register()}
        >
          {text.registerTransfer}
        </Button>
        <Notice message={message} error={message !== null && message !== text.transferDone} />
      </Card>
    </li>
  );
}

function RejectedRequest({
  row,
  api,
  onChanged,
}: {
  row: RefundQueueRow;
  api: CourseRefundsApi;
  onChanged: (message: string) => void;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const reopen = async () => {
    setBusy(true);
    const result = await api.reopen(row.requestId, note.trim());
    setBusy(false);
    const error = actionError(result);
    setMessage(error ?? text.reopenDone);
    if (!error) onChanged(text.reopenDone);
  };
  return (
    <li>
      <Card framed lift={false} className="flex flex-col gap-3 p-4">
        <RequestFacts row={row} />
        {row.resolutionNote ? (
          <p className="text-sm text-fg-muted">{text.rejectedNote(row.resolutionNote)}</p>
        ) : null}
        <TextAreaField
          label={text.reopenNoteLabel}
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
        <Button
          className="self-start"
          disabled={busy || note.trim().length < 3}
          onClick={() => void reopen()}
        >
          {text.reopen}
        </Button>
        <Notice message={message} error={message !== null && message !== text.reopenDone} />
      </Card>
    </li>
  );
}

function IncidentRow({
  incident,
  api,
  onChanged,
}: {
  incident: MoneyIncident;
  api: CourseRefundsApi;
  onChanged: (message: string) => void;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Descartar no devuelve dinero y no se deshace, así que también pide el sí
  const [dismissing, setDismissing] = useState(false);
  const refund = async () => {
    setBusy(true);
    const result = await api.send({ incidentId: incident.incidentId });
    setBusy(false);
    setConfirming(false);
    setIsError(!result.ok);
    setMessage(result.ok ? text.sendDone[result.status] : failureText(result.reason));
    if (result.ok) onChanged(text.sendDone[result.status]);
  };
  const dismiss = async () => {
    setBusy(true);
    const result = await api.dismiss(incident.incidentId, note.trim());
    setBusy(false);
    setDismissing(false);
    const error = actionError(result);
    setIsError(error !== null);
    setMessage(error ?? text.dismissDone);
    if (!error) onChanged(text.dismissDone);
  };
  return (
    <li>
      <Card framed lift={false} className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-fg">{pick(text.incidentKinds, incident.kind)}</p>
          {incident.amountCents !== null ? (
            <span className="text-sm text-fg-muted">
              {text.amount(money(incident.amountCents / 100))}
            </span>
          ) : null}
        </div>
        <p className="text-sm text-fg-muted">
          {text.student(incident.studentAlias)}, {longDate(incident.createdAt)}
        </p>
        <TextField
          label={text.dismissNote}
          value={note}
          disabled={dismissing}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
        {confirming ? (
          <ConfirmPanel
            title={text.confirmRefundTitle}
            body={text.confirmRefundBody(
              incident.amountCents === null ? null : money(incident.amountCents / 100),
              text.student(incident.studentAlias),
            )}
            confirmLabel={text.confirmRefundYes}
            busy={busy}
            onConfirm={() => void refund()}
            onCancel={() => {
              setConfirming(false);
            }}
          />
        ) : null}
        {dismissing ? (
          <ConfirmPanel
            title={dismissText.title}
            body={dismissText.body(text.student(incident.studentAlias), note.trim())}
            confirmLabel={dismissText.confirm}
            busy={busy}
            onConfirm={() => void dismiss()}
            onCancel={() => {
              setDismissing(false);
            }}
          />
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy || confirming || dismissing}
            onClick={() => {
              setConfirming(true);
            }}
          >
            {text.refundIncident}
          </Button>
          <Button
            variant="secondary"
            disabled={busy || confirming || dismissing || note.trim().length < 3}
            onClick={() => {
              setDismissing(true);
            }}
          >
            {text.dismiss}
          </Button>
        </div>
        <Notice message={message} error={isError} />
      </Card>
    </li>
  );
}

function ExceptionSearch({
  api,
  onChanged,
}: {
  api: CourseRefundsApi;
  onChanged: (message: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [orders, setOrders] = useState<FoundOrder[] | null>(null);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState<'search' | 'open' | null>(null);
  const search = async () => {
    setBusy('search');
    const result = await api.find(email.trim());
    setBusy(null);
    if (!result.ok) {
      setIsError(true);
      setMessage(failureText(result.reason));
      return;
    }
    setMessage(null);
    setOrders(result.value);
  };
  const open = async (orderId: string) => {
    setBusy('open');
    const result = await api.openException(orderId, note.trim());
    setBusy(null);
    const error = actionError(result);
    setIsError(error !== null);
    setMessage(error ?? text.exceptionDone);
    if (!error) {
      setOrders(null);
      onChanged(text.exceptionDone);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-fg-muted">{text.exceptionHint}</p>
      <TextField
        label={text.exceptionEmail}
        type="email"
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
        }}
      />
      <Button
        variant="secondary"
        className="self-start"
        disabled={email.trim().length < 3 || busy !== null}
        onClick={() => void search()}
      >
        {busy === 'search' ? text.searching : text.exceptionSearch}
      </Button>
      {orders !== null && orders.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.exceptionNoResults}</p>
      ) : null}
      {orders !== null && orders.length > 0 ? (
        <>
          <TextAreaField
            label={text.exceptionNote}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {orders.map((order) => (
              <li key={order.orderId} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-fg">
                  {order.title ?? commerceLaneText.refunds.untitled}, {money(order.chargedMxn)},{' '}
                  {longDate(order.paidAt)}
                </span>
                {order.hasRequest ? (
                  <Badge>{text.exceptionHasRequest}</Badge>
                ) : (
                  <Button
                    variant="secondary"
                    disabled={note.trim().length < 3 || busy !== null}
                    onClick={() => void open(order.orderId)}
                  >
                    {busy === 'open' ? text.opening : text.exceptionOpen}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <Notice message={message} error={isError} />
    </div>
  );
}

/** Lo que falta por resolver de un tipo. Sin nada pendiente no se pinta */
function Group({
  id,
  title,
  hint,
  children,
  count,
}: {
  id: string;
  title: string;
  hint?: string;
  children: ReactNode;
  count: number;
}) {
  if (count === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div>
        <CardTitle id={id}>{`${title} (${String(count)})`}</CardTitle>
        {hint ? <p className="text-sm text-fg-muted">{hint}</p> : null}
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">{children}</ul>
    </section>
  );
}

export function RefundsSection({
  api = defaultApi,
  onChanged,
  children,
}: {
  api?: CourseRefundsApi;
  /** Avisa que algo se resolvió, para que el encabezado del panel cuente de nuevo */
  onChanged?: () => void;
  /** Las compras, que van entre lo pendiente y lo plegado */
  children?: ReactNode;
}) {
  const load = useCallback(async () => {
    const [queue, incidents] = await Promise.all([api.loadQueue(), api.loadIncidents()]);
    return { queue, incidents };
  }, [api]);
  const { state, retry } = useLoaded(load);
  // El aviso de la última acción vive aquí, porque al recargar la lista cada tarjeta se vuelve a pintar
  const [notice, setNotice] = useState<string | null>(null);
  const changed = (message: string) => {
    setNotice(message);
    retry();
    onChanged?.();
  };

  let body: ReactNode;
  let rest: ReactNode = null;
  if (state.status === 'loading') {
    body = <LoadingState label={text.loading} />;
  } else if (state.status === 'error' || !state.value.queue.ok || !state.value.incidents.ok) {
    const forbidden =
      state.status === 'ready' &&
      ((!state.value.queue.ok && state.value.queue.reason === 'forbidden') ||
        (!state.value.incidents.ok && state.value.incidents.reason === 'forbidden'));
    body = (
      <LoadFailed
        title={text.errorTitle}
        body={forbidden ? text.forbidden : text.errorBody}
        onRetry={retry}
      />
    );
  } else {
    const rows = state.value.queue.value;
    const incidents = state.value.incidents.value;
    const pending = rows.filter((row) => row.status === 'requested');
    const approved = rows.filter(
      (row) =>
        (row.status === 'approved' || row.status === 'refunding') && row.payout !== 'transfer',
    );
    // Solo las últimas rechazadas cuya orden sigue pagada, que son las que se pueden reabrir
    const rejected = rows
      .filter((row) => row.status === 'rejected' && row.orderStatus === 'paid')
      .slice(0, 10);
    const transfers = rows.filter((row) => row.status === 'approved' && row.payout === 'transfer');
    body = (
      <>
        <Group id="dev-pendientes" title={text.pendingTitle} count={pending.length}>
          {pending.map((row) => (
            <PendingRequest key={row.requestId} row={row} api={api} onChanged={changed} />
          ))}
        </Group>
        <Group id="dev-aprobadas" title={text.approvedTitle} count={approved.length}>
          {approved.map((row) => (
            <ApprovedRequest key={row.requestId} row={row} api={api} onChanged={changed} />
          ))}
        </Group>
        <Group
          id="dev-transferencias"
          title={text.transferTitle}
          hint={text.transferHint}
          count={transfers.length}
        >
          {transfers.map((row) => (
            <TransferRequest key={row.requestId} row={row} api={api} onChanged={changed} />
          ))}
        </Group>
        <Group id="dev-incidentes" title={text.incidentsTitle} count={incidents.length}>
          {incidents.map((incident) => (
            <IncidentRow
              key={incident.incidentId}
              incident={incident}
              api={api}
              onChanged={changed}
            />
          ))}
        </Group>
        {pending.length + approved.length + transfers.length + incidents.length === 0 ? (
          <p className="text-sm text-fg-muted">{text.nothingPending}</p>
        ) : null}
      </>
    );
    rest = (
      <>
        {rejected.length > 0 ? (
          <Disclosure title={text.rejectedTitle} summary={String(rejected.length)}>
            <p className="text-sm text-fg-muted">{text.rejectedHint}</p>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {rejected.map((row) => (
                <RejectedRequest key={row.requestId} row={row} api={api} onChanged={changed} />
              ))}
            </ul>
          </Disclosure>
        ) : null}
        <Disclosure title={text.exceptionTitle} summary={text.exceptionSummary}>
          <ExceptionSearch api={api} onChanged={changed} />
        </Disclosure>
      </>
    );
  }

  return (
    <>
      <Notice message={notice} error={false} />
      {body}
      {children}
      {rest}
    </>
  );
}
