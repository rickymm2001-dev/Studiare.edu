// Pagos a instructores, la parte de abajo de Regalías del mes. Cerrar el mes que se ve, lo que le toca a cada instructor
// con lo pagado y lo pendiente, anotar una transferencia que ya se hizo en el banco y anularla con su motivo. Las cuentas
// vienen de la base. Aquí no se calcula ningún monto, solo se muestra
import { useState } from 'react';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import {
  payoutLedgerApi,
  type LedgerBalance,
  type LedgerClose,
  type LedgerPayout,
  type PayoutLedger as Ledger,
  type PayoutLedgerApi,
} from '@/data/admin/royalty/payoutLedger';
import { SERVER_UPDATE_NEEDED } from '@/data/admin/royalty/royaltyReport';
import { askSecondFactor } from '@/features/physician/secondFactor';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { dayLabel, monthLabel } from '../commissionMonths';
import { showDate, todayInMerida } from '../courseAdminDates';
import { ActionNote, ConfirmPanel, FailureNotice } from '../CourseAdminShared';
import { failureOf, failureText, useActionNote, useCourseAdminLoad } from '../courseAdminState';
import { RowAction, RowActions } from '../RowAction';
import { statusTone } from '../tableStyles';
import {
  canVoid,
  closeStateOf,
  isPaidOnAllowed,
  ledgerName,
  readPayoutAmount,
  typedAmount,
  type CloseState,
} from './payoutLedgerView';

const text = royaltyTaxesText.ledger;

/** El texto de una acción que falló. Si falta el segundo factor, además lo pide */
function actionError(result: Extract<CourseAdminResult<unknown>, { ok: false }>): string {
  if (result.reason === 'not_admin') askSecondFactor();
  return failureText(failureOf(result));
}

/** month es el mes que se ve en el reporte, AAAA-MM-01. Es el que se puede cerrar */
export function PayoutLedger({
  month,
  api = payoutLedgerApi,
}: {
  month: string;
  api?: PayoutLedgerApi;
}) {
  const { state, reload, refresh } = useCourseAdminLoad(() => api.balance(), 'ledger');
  const { note, setNote } = useActionNote();
  const done = (message: string) => {
    setNote({ kind: 'ok', text: message });
    // Sin quitar de la pantalla lo que ya estaba, para no perder el lugar
    refresh();
  };

  return (
    <section
      aria-labelledby="regalias-pagos"
      className="flex flex-col gap-3 border-t border-line pt-4"
    >
      <div className="flex flex-col gap-1">
        <h3 id="regalias-pagos" className="m-0 text-base font-bold">
          {text.title}
        </h3>
        <p className="m-0 text-sm text-fg-muted">{text.hint}</p>
      </div>
      {state.status === 'failed' ? (
        state.failure.message === SERVER_UPDATE_NEEDED ? (
          <p role="status" className="rounded-lg bg-muted p-3 text-sm">
            {text.unavailable}
          </p>
        ) : (
          <FailureNotice failure={state.failure} onRetry={reload} />
        )
      ) : state.status === 'loading' ? (
        <LoadingState />
      ) : (
        <>
          <ActionNote note={note} />
          <CloseMonth
            key={month}
            ledger={state.value}
            month={month}
            close={(value) => api.closeMonth(value)}
            onDone={done}
          />
          <Balances
            ledger={state.value}
            pay={(draft) => api.recordPayout(draft)}
            onDone={done}
            onProblem={(message) => {
              setNote({ kind: 'error', text: message });
            }}
          />
          <Payouts
            payouts={state.value.payouts}
            voidPayout={(id, reason) => api.voidPayout(id, reason)}
            onDone={done}
          />
        </>
      )}
    </section>
  );
}

const whyNot = (status: Exclude<CloseState, { kind: 'open' }>): string =>
  status.kind === 'not_yet'
    ? text.notYet
    : status.kind === 'closed'
      ? text.alreadyClosed
      : text.inOrder(monthLabel(status.next));

function CloseMonth({
  ledger,
  month,
  close,
  onDone,
}: {
  ledger: Ledger;
  month: string;
  close: PayoutLedgerApi['closeMonth'];
  onDone: (message: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = closeStateOf(ledger, month);
  const label = monthLabel(month);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    const result = await close(month);
    setBusy(false);
    if (!result.ok) {
      setError(actionError(result));
      return;
    }
    setConfirming(false);
    onDone(text.closed(monthLabel(result.value)));
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-sm font-semibold">
        {text.closedThrough(
          ledger.closedThrough === null ? null : monthLabel(ledger.closedThrough),
        )}
      </p>
      {confirming ? (
        <ConfirmPanel
          tone="primary"
          title={text.closeTitle(label)}
          body={text.closeBody}
          confirmLabel={busy ? text.closing : text.closeConfirm}
          busy={busy}
          error={error}
          onConfirm={() => void confirm()}
          onCancel={() => {
            setConfirming(false);
            setError(null);
          }}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            disabled={status.kind !== 'open'}
            onClick={() => {
              setConfirming(true);
            }}
          >
            {text.close(label)}
          </Button>
          {status.kind === 'open' ? null : (
            <p className="m-0 text-sm text-fg-muted">{whyNot(status)}</p>
          )}
        </div>
      )}
    </div>
  );
}

function Balances({
  ledger,
  pay,
  onDone,
  onProblem,
}: {
  ledger: Ledger;
  pay: PayoutLedgerApi['recordPayout'];
  onDone: (message: string) => void;
  onProblem: (message: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  if (ledger.rows.length === 0) {
    return <p className="m-0 text-sm text-fg-muted">{text.empty}</p>;
  }
  return (
    <>
      <ResultTable
        caption={text.balanceTitle}
        rows={ledger.rows}
        rowKey={(row) => row.instructorId}
        detail={(row) =>
          open === row.instructorId ? (
            <PayPanel
              row={row}
              closes={ledger.closes}
              pay={pay}
              onDone={(message) => {
                setOpen(null);
                onDone(message);
              }}
              onCancel={() => {
                setOpen(null);
              }}
            />
          ) : null
        }
        columns={[
          {
            id: 'instructor',
            header: text.colInstructor,
            title: true,
            cell: (row) => ledgerName(row.name),
          },
          {
            id: 'owed',
            header: text.colOwed,
            align: 'right',
            className: 'whitespace-nowrap',
            cell: (row) => formatMxn(row.owedMxn),
          },
          {
            id: 'paid',
            header: text.colPaid,
            align: 'right',
            className: 'whitespace-nowrap',
            cell: (row) => formatMxn(row.paidMxn),
          },
          {
            id: 'pending',
            header: text.colPending,
            align: 'right',
            className: 'whitespace-nowrap',
            cell: (row) => <span className="font-semibold">{formatMxn(row.pendingMxn)}</span>,
          },
          {
            id: 'actions',
            header: text.colActions,
            actions: true,
            cell: (row) => (
              <RowActions>
                <RowAction
                  aria-label={text.payFor(ledgerName(row.name))}
                  onClick={() => {
                    if (row.pendingMxn <= 0) onProblem(text.nothingPending(ledgerName(row.name)));
                    else setOpen(row.instructorId);
                  }}
                >
                  {text.payButton}
                </RowAction>
              </RowActions>
            ),
          },
        ]}
      />
      {ledger.unassignedMxn !== 0 ? (
        <p className="m-0 text-sm text-fg-muted">
          {text.unassigned(formatMxn(ledger.unassignedMxn))}
        </p>
      ) : null}
    </>
  );
}

function PayPanel({
  row,
  closes,
  pay,
  onDone,
  onCancel,
}: {
  row: LedgerBalance;
  closes: readonly LedgerClose[];
  pay: PayoutLedgerApi['recordPayout'];
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [today] = useState(() => todayInMerida());
  const [amount, setAmount] = useState(() => typedAmount(row.pendingMxn));
  const [month, setMonth] = useState(closes[0]?.month ?? '');
  const [paidOn, setPaidOn] = useState(today);
  const [reference, setReference] = useState('');
  const [receipt, setReceipt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = readPayoutAmount(amount, row.pendingMxn);
  const dayOk = isPaidOnAllowed(paidOn, today);
  const name = ledgerName(row.name);

  const confirm = async () => {
    if (reference.trim() === '') {
      setError(text.referenceRequired);
      return;
    }
    if (value === null || !dayOk || month === '') return;
    setBusy(true);
    setError(null);
    const result = await pay({
      instructorId: row.instructorId,
      month,
      amountMxn: value,
      paidOn,
      reference: reference.trim(),
      receiptPath: receipt.trim() === '' ? null : receipt.trim(),
    });
    setBusy(false);
    if (result.ok) onDone(text.paid);
    else setError(actionError(result));
  };

  return (
    <ConfirmPanel
      tone="primary"
      title={text.payTitle(name)}
      body={text.payBody(formatMxn(row.pendingMxn))}
      confirmLabel={busy ? text.paying : text.payConfirm}
      busy={busy}
      error={error}
      confirmDisabled={value === null || !dayOk || month === ''}
      onConfirm={() => void confirm()}
      onCancel={onCancel}
    >
      <div className="flex flex-wrap items-start gap-3">
        <TextField
          label={text.amount}
          value={amount}
          inputMode="decimal"
          autoComplete="off"
          maxLength={12}
          error={value === null ? text.amountInvalid : null}
          onChange={(event) => {
            setAmount(event.target.value);
          }}
        />
        <SelectField
          label={text.month}
          value={month}
          options={closes.map((close) => ({ value: close.month, label: monthLabel(close.month) }))}
          onChange={(event) => {
            setMonth(event.target.value);
          }}
        />
        <TextField
          type="date"
          label={text.paidOn}
          value={paidOn}
          max={today}
          error={dayOk ? null : text.paidOnInvalid}
          onChange={(event) => {
            setPaidOn(event.target.value);
          }}
        />
      </div>
      <TextField
        className="max-w-md"
        label={text.reference}
        hint={text.referenceHint}
        value={reference}
        maxLength={120}
        autoComplete="off"
        onChange={(event) => {
          setError(null);
          setReference(event.target.value);
        }}
      />
      <TextField
        className="max-w-md"
        label={text.receipt}
        hint={text.receiptHint}
        value={receipt}
        maxLength={300}
        autoComplete="off"
        onChange={(event) => {
          setReceipt(event.target.value);
        }}
      />
    </ConfirmPanel>
  );
}

function Payouts({
  payouts,
  voidPayout,
  onDone,
}: {
  payouts: readonly LedgerPayout[];
  voidPayout: PayoutLedgerApi['voidPayout'];
  onDone: (message: string) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <h4 className="m-0 text-sm font-bold">{text.payoutsTitle}</h4>
      {payouts.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{text.payoutsEmpty}</p>
      ) : (
        <ResultTable
          caption={text.payoutsTitle}
          rows={payouts}
          rowKey={(payout) => String(payout.id)}
          detail={(payout) =>
            open === payout.id ? (
              <VoidPanel
                payout={payout}
                voidPayout={voidPayout}
                onDone={(message) => {
                  setOpen(null);
                  onDone(message);
                }}
                onCancel={() => {
                  setOpen(null);
                }}
              />
            ) : null
          }
          columns={[
            {
              id: 'instructor',
              header: text.colInstructor,
              title: true,
              cell: (payout) => ledgerName(payout.name),
            },
            {
              id: 'paidOn',
              header: text.colPaidOn,
              className: 'whitespace-nowrap',
              cell: (payout) => dayLabel(payout.paidOn),
            },
            { id: 'month', header: text.colMonth, cell: (payout) => monthLabel(payout.month) },
            {
              id: 'amount',
              header: text.colAmount,
              align: 'right',
              className: 'whitespace-nowrap',
              cell: (payout) => (
                <>
                  <span className="font-semibold">{formatMxn(payout.amountMxn)}</span>
                  {payout.voided ? (
                    <span className={`block ${statusTone.bad}`}>{text.voided}</span>
                  ) : null}
                </>
              ),
            },
            {
              id: 'reference',
              header: text.colReference,
              cell: (payout) => (
                <>
                  <span className="break-all">{payout.reference}</span>
                  {payout.note === null ? null : (
                    <span className="block text-xs text-fg-muted">{text.voids(payout.note)}</span>
                  )}
                  {payout.receiptPath === null ? null : (
                    <span className="block text-xs break-all text-fg-muted">
                      {text.receiptAt(payout.receiptPath)}
                    </span>
                  )}
                  <span className="block text-xs text-fg-muted">
                    {text.recordedBy(payout.createdBy, showDate(payout.createdAt))}
                  </span>
                </>
              ),
            },
            {
              id: 'actions',
              header: text.colActions,
              actions: true,
              cell: (payout) =>
                canVoid(payout) ? (
                  <RowActions>
                    <RowAction
                      aria-label={text.voidFor(
                        ledgerName(payout.name),
                        formatMxn(payout.amountMxn),
                      )}
                      onClick={() => {
                        setOpen(payout.id);
                      }}
                    >
                      {text.voidButton}
                    </RowAction>
                  </RowActions>
                ) : null,
            },
          ]}
        />
      )}
    </div>
  );
}

/** Lo que pide la base para anular, de 3 a 300 caracteres sin los espacios de las orillas */
const REASON_MIN = 3;
const REASON_MAX = 300;

function VoidPanel({
  payout,
  voidPayout,
  onDone,
  onCancel,
}: {
  payout: LedgerPayout;
  voidPayout: PayoutLedgerApi['voidPayout'];
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    const typed = reason.trim();
    if (typed.length < REASON_MIN || typed.length > REASON_MAX) {
      setError(text.reasonRequired);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await voidPayout(payout.id, typed);
    setBusy(false);
    if (result.ok) onDone(text.voidDone);
    else setError(actionError(result));
  };
  return (
    <ConfirmPanel
      title={text.voidTitle}
      body={text.voidBody(formatMxn(payout.amountMxn), ledgerName(payout.name))}
      confirmLabel={busy ? text.voiding : text.voidConfirm}
      busy={busy}
      error={error}
      onConfirm={() => void confirm()}
      onCancel={onCancel}
    >
      <TextField
        className="max-w-md"
        label={text.reason}
        hint={text.reasonHint}
        value={reason}
        maxLength={REASON_MAX}
        autoComplete="off"
        onChange={(event) => {
          setError(null);
          setReason(event.target.value);
        }}
      />
    </ConfirmPanel>
  );
}
