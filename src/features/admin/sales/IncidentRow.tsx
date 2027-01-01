// Un cobro que no cuadró con su compra, con lo que se puede hacer con él. Dar el acceso, devolverlo, cerrarlo como ya
// devuelto o descartarlo. Ninguna de las cuatro se deshace, así que cada una pide confirmar
import { useState } from 'react';
import { Link } from 'react-router';
import type { AdminRefundResult, MoneyIncident } from '@/data/admin/courseRefundsAdmin';
import { longDate } from '@/features/billing/planState';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { TextField } from '@/ui/components/field';
import { text as adminText } from '../courseAdminState';
import { targetState } from '../panelTarget';
import { DeskHeader, Notice } from './RefundParts';
import { failureText, incidentError, money, pick, type CourseRefundsApi } from './refundsApi';

const text = commerceLaneText.refunds.admin;
const incidentText = adminText.moneyIncidents;
const dismissText = adminText.confirms.dismissCharge;

/** Los cobros que dejaron al alumno pagado y sin acceso. Su orden nunca se activó */
const NO_ACCESS_KINDS: ReadonlySet<string> = new Set(['amount_mismatch', 'intent_conflict']);
/** Los únicos que la función course-refund sabe devolver sola, y solo con un cobro de Stripe */
const AUTO_REFUND_KINDS: ReadonlySet<string> = new Set(['paid_after_close', 'duplicate_payment']);
/** Un cobro repetido ya dio su acceso con la primera compra, así que no se le da otro */
const GRANT_KINDS: ReadonlySet<string> = new Set([
  'amount_mismatch',
  'intent_conflict',
  'paid_after_close',
]);

const linkClass =
  'inline-flex min-h-9 items-center text-sm font-semibold text-primary-ink underline-offset-4 hover:underline pointer-coarse:min-h-touch';

type IncidentAsk = 'refund' | 'dismiss' | 'grant' | 'transfer';

export function IncidentRow({
  incident,
  api,
  locked,
  onDone,
}: {
  incident: MoneyIncident;
  api: CourseRefundsApi;
  locked: boolean;
  onDone: (message: string) => void;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo que se pidió y espera el sí
  const [asking, setAsking] = useState<IncidentAsk | null>(null);
  const student = text.student(incident.studentAlias);
  const cleanNote = note.trim();
  const noteMissing = cleanNote.length < 3;
  const mercadoPago = incident.provider === 'mercadopago';
  const noAccess = NO_ACCESS_KINDS.has(incident.kind);
  // Con el servidor de antes solo existen devolver y descartar
  const canRefund = AUTO_REFUND_KINDS.has(incident.kind) && !mercadoPago;
  const canGrant = incident.extended && GRANT_KINDS.has(incident.kind);
  const canCloseByTransfer = incident.extended && (mercadoPago || noAccess);
  const bought = incidentText.bought(incident.title, incident.items);
  const amount = incident.amountCents === null ? null : money(incident.amountCents / 100);
  const kind = Object.hasOwn(incidentText.kinds, incident.kind)
    ? pick(incidentText.kinds, incident.kind)
    : pick(text.incidentKinds, incident.kind);

  const refund = async () => {
    setBusy(true);
    const result = await api.send({ incidentId: incident.incidentId });
    setBusy(false);
    setAsking(null);
    if (result.ok) onDone(text.sendDone[result.status]);
    else setError(failureText(result.reason));
  };
  /** Las tres que cierran el cobro con una nota. Cada una dice lo suyo al terminar */
  const close = async (
    run: (
      incidentId: number,
      note: string,
    ) => Promise<AdminRefundResult<{ ok: boolean; reason?: string }>>,
    done: string,
  ) => {
    setBusy(true);
    const result = await run(incident.incidentId, cleanNote);
    setBusy(false);
    setAsking(null);
    const problem = incidentError(result);
    setError(problem);
    if (problem === null) onDone(done);
  };
  const ask = (what: IncidentAsk) => () => {
    setError(null);
    setAsking(what);
  };
  const dialogs: Record<
    IncidentAsk,
    { title: string; body: string; confirm: string; run: () => Promise<void> }
  > = {
    refund: {
      title: text.confirmRefundTitle,
      body: text.confirmRefundBody(amount, student),
      confirm: text.confirmRefundYes,
      run: refund,
    },
    grant: {
      title: incidentText.grant.title,
      body: incidentText.grant.body(student, bought, cleanNote),
      confirm: incidentText.grant.confirm,
      run: () => close(api.grantAccess, incidentText.grant.done),
    },
    transfer: {
      title: incidentText.transfer.title,
      body: incidentText.transfer.body(student, cleanNote),
      confirm: incidentText.transfer.confirm,
      run: () => close(api.closeByTransfer, incidentText.transfer.done),
    },
    dismiss: {
      title: dismissText.title,
      body: dismissText.body(student, cleanNote),
      confirm: dismissText.confirm,
      run: () => close(api.dismiss, text.dismissDone),
    },
  };
  // Pasarela e identificadores, que solo hacen falta para buscar el cobro
  const hasIds =
    incident.extended && Boolean(incident.provider ?? incident.paymentIntent ?? incident.orderId);
  const blocked = busy || locked || asking !== null;
  // Cuando la compra tiene nombre va arriba, y lo que pasó con el cobro queda debajo
  const heading = incident.extended ? bought : kind;
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <DeskHeader title={heading} student={student} email={incident.studentEmail} amount={amount} />
      <div className="flex flex-col items-start gap-1.5 text-sm text-fg-muted">
        {noAccess ? <Badge variant="warning">{incidentText.noAccessBadge}</Badge> : null}
        {incident.extended ? <p className="m-0 text-fg">{kind}</p> : null}
        {incident.expectedCents !== null ? (
          <p className="m-0 flex flex-wrap gap-x-3">
            {/* De un cobro que ya era de otra compra no se guarda lo recibido. El monto es el precio de la orden */}
            {noAccess && incident.kind !== 'intent_conflict' && amount !== null ? (
              <span>{incidentText.received(amount)}</span>
            ) : null}
            <span>{incidentText.expected(money(incident.expectedCents / 100))}</span>
          </p>
        ) : null}
        {noAccess ? <p className="m-0">{incidentText.noAccessHint}</p> : null}
        {mercadoPago ? <p className="m-0">{incidentText.mercadoPagoHint}</p> : null}
        <p className="m-0">{adminText.salesDesk.chargedOn(longDate(incident.createdAt))}</p>
        {hasIds ? (
          <details>
            <summary className="flex min-h-9 cursor-pointer items-center font-semibold text-fg-muted hover:text-fg pointer-coarse:min-h-touch">
              {adminText.salesDesk.chargeData}
            </summary>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {incident.provider ? (
                <li>{incidentText.paidWith(pick(incidentText.providers, incident.provider))}</li>
              ) : null}
              {incident.paymentIntent ? (
                <li className="break-all">{incidentText.charge(incident.paymentIntent)}</li>
              ) : null}
              {incident.orderId ? (
                <li className="break-all">{incidentText.order(incident.orderId)}</li>
              ) : null}
            </ul>
          </details>
        ) : null}
      </div>
      <TextField
        label={incident.extended ? incidentText.noteLabel : text.dismissNote}
        {...(incident.extended ? { hint: incidentText.noteHint } : {})}
        value={note}
        disabled={asking !== null}
        onChange={(event) => {
          setNote(event.target.value);
        }}
      />
      <Notice message={error} error />
      <div className="flex flex-wrap items-center gap-2">
        {canGrant ? (
          <Button variant="tint" disabled={blocked || noteMissing} onClick={ask('grant')}>
            {incidentText.grant.button}
          </Button>
        ) : null}
        {canRefund ? (
          <Button
            variant={canGrant ? 'secondary' : 'tint'}
            disabled={blocked}
            onClick={ask('refund')}
          >
            {text.refundIncident}
          </Button>
        ) : null}
        {canCloseByTransfer ? (
          <Button variant="secondary" disabled={blocked || noteMissing} onClick={ask('transfer')}>
            {incidentText.transfer.button}
          </Button>
        ) : null}
        <Button variant="ghost" disabled={blocked || noteMissing} onClick={ask('dismiss')}>
          {text.dismiss}
        </Button>
      </div>
      {incident.orderId || incident.userId ? (
        <div className="flex flex-wrap gap-x-5">
          {incident.orderId ? (
            <Link
              to={panelsNav.paths.adminSales}
              state={targetState({ orderId: incident.orderId })}
              aria-label={incidentText.seeOrderFor(student)}
              className={linkClass}
            >
              {incidentText.seeOrder}
            </Link>
          ) : null}
          {incident.userId ? (
            <Link
              to={panelsNav.paths.adminPeople}
              state={targetState({
                person: {
                  userId: incident.userId,
                  email: incident.studentEmail,
                  alias: incident.studentAlias,
                },
              })}
              aria-label={incidentText.seePersonFor(student)}
              className={linkClass}
            >
              {incidentText.seePerson}
            </Link>
          ) : null}
        </div>
      ) : null}
      {/* Uno solo por confirmar. Sale del árbol al cerrarse, y el foco vuelve al botón que lo abrió */}
      {(Object.keys(dialogs) as IncidentAsk[]).map((what) => (
        <ConfirmDialog
          key={what}
          open={asking === what}
          danger={what !== 'grant'}
          title={dialogs[what].title}
          body={dialogs[what].body}
          confirmLabel={dialogs[what].confirm}
          cancelLabel={adminText.cancel}
          busy={busy}
          onConfirm={() => void dialogs[what].run()}
          onCancel={() => {
            setAsking(null);
          }}
        />
      ))}
    </li>
  );
}
