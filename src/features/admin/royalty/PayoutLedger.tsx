// El libro de pagos a instructores. Cerrar el mes que se ve, lo que le toca a cada instructor con lo pagado y lo pendiente, y
// anotar una transferencia que ya se hizo en el banco. Las cuentas vienen de la base. Aquí no se calcula ningún monto, solo
// se muestra. Los pagos ya anotados viven en PayoutsDrawer.tsx
import { Banknote, Lock } from 'lucide-react';
import { useState } from 'react';
import { formatMxn } from '@/data/admin/courses/money';
import type {
  LedgerBalance,
  LedgerClose,
  PayoutLedger as Ledger,
  PayoutLedgerApi,
} from '@/data/admin/royalty/payoutLedger';
import { SERVER_UPDATE_NEEDED } from '@/data/admin/royalty/royaltyReport';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { SelectField, TextField } from '@/ui/components/field';
import { ProgressBar } from '@/ui/components/progress-bar';
import { ResultTable } from '@/ui/components/result-table';
import { SideDrawer } from '@/ui/components/side-drawer';
import { LoadingState } from '@/ui/states/states';
import { monthLabel } from '../commissionMonths';
import { todayInMerida } from '../courseAdminDates';
import { ActionNote, FailureNotice } from '../CourseAdminShared';
import { text as adminText, useActionNote, type LoadState } from '../courseAdminState';
import { PaymentsSection } from '../payments/PaymentsSection';
import { actionError } from './ledgerAction';
import {
  closeStateOf,
  isPaidOnAllowed,
  ledgerName,
  readPayoutAmount,
  typedAmount,
  type CloseState,
} from './payoutLedgerView';

const text = royaltyTaxesText.ledger;

const whyNot = (status: Exclude<CloseState, { kind: 'open' }>): string =>
  status.kind === 'not_yet'
    ? text.notYet
    : status.kind === 'closed'
      ? text.alreadyClosed
      : text.inOrder(monthLabel(status.next));

export function CloseMonth({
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
    <>
      <Button
        variant="secondary"
        disabled={status.kind !== 'open'}
        onClick={() => {
          setConfirming(true);
        }}
      >
        <Lock aria-hidden />
        {text.close(label)}
      </Button>
      {status.kind === 'open' ? null : (
        // Sin ancho propio, para que la razón baje a su línea y no empuje los botones
        <p className="m-0 w-0 min-w-full text-sm text-fg-muted">{whyNot(status)}</p>
      )}
      <ConfirmDialog
        open={confirming}
        title={text.closeTitle(label)}
        body={text.closeBody}
        confirmLabel={busy ? text.closing : text.closeConfirm}
        cancelLabel={adminText.cancel}
        busy={busy}
        onConfirm={() => void confirm()}
        onCancel={() => {
          setConfirming(false);
          setError(null);
        }}
      >
        {error ? (
          <p role="alert" className="m-0 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </ConfirmDialog>
    </>
  );
}

/** Lo que le toca a cada instructor en los meses cerrados, lo pagado y lo pendiente, con el cajón para anotar un pago */
export function LedgerBalances({
  state,
  onRetry,
  pay,
  onPaid,
}: {
  state: LoadState<Ledger>;
  onRetry: () => void;
  pay: PayoutLedgerApi['recordPayout'];
  onPaid: () => void;
}) {
  const { note, setNote } = useActionNote();
  const [paying, setPaying] = useState<LedgerBalance | null>(null);
  const ledger = state.status === 'ready' ? state.value : null;
  return (
    <PaymentsSection
      title={text.balanceTitle}
      hint={
        ledger === null
          ? null
          : text.closedThrough(
              ledger.closedThrough === null ? null : monthLabel(ledger.closedThrough),
            )
      }
    >
      {state.status === 'loading' ? <LoadingState /> : null}
      {state.status === 'failed' ? (
        state.failure.message === SERVER_UPDATE_NEEDED ? (
          <p role="status" className="m-0 rounded-lg bg-muted p-3 text-sm">
            {text.unavailable}
          </p>
        ) : (
          <FailureNotice failure={state.failure} onRetry={onRetry} />
        )
      ) : null}
      {ledger === null ? null : (
        <>
          <ActionNote note={note} />
          {ledger.rows.length === 0 ? (
            <p className="m-0 text-sm text-fg-muted">{text.empty}</p>
          ) : (
            <ResultTable
              caption={text.balanceTitle}
              rows={ledger.rows}
              rowKey={(row) => row.instructorId}
              columns={[
                {
                  id: 'instructor',
                  header: text.colInstructor,
                  title: true,
                  className: 'align-middle',
                  cell: (row) => (
                    <span className="flex min-w-0 items-center gap-3">
                      <Avatar name={ledgerName(row.name)} className="shrink-0" />
                      <span className="min-w-0 break-words">{ledgerName(row.name)}</span>
                    </span>
                  ),
                },
                {
                  id: 'owed',
                  header: text.colOwed,
                  align: 'right',
                  className: 'align-middle whitespace-nowrap tabular-nums',
                  cell: (row) => formatMxn(row.owedMxn),
                },
                {
                  id: 'paid',
                  header: text.colPaid,
                  className: 'align-middle whitespace-nowrap tabular-nums',
                  cell: (row) => <Paid row={row} />,
                },
                {
                  id: 'pending',
                  header: text.colPending,
                  align: 'right',
                  className: 'align-middle whitespace-nowrap tabular-nums',
                  cell: (row) => <span className="font-bold">{formatMxn(row.pendingMxn)}</span>,
                },
                {
                  id: 'actions',
                  header: text.colActions,
                  actions: true,
                  className: 'align-middle',
                  cell: (row) =>
                    row.pendingMxn > 0 ? (
                      <Button
                        variant="tint"
                        size="sm"
                        className="min-h-touch sm:min-h-9"
                        aria-label={text.payFor(ledgerName(row.name))}
                        onClick={() => {
                          setNote(null);
                          setPaying(row);
                        }}
                      >
                        {text.payButton}
                      </Button>
                    ) : row.pendingMxn < 0 ? (
                      <Badge variant="neutral">{text.carried}</Badge>
                    ) : (
                      <Badge variant="success">{text.upToDate}</Badge>
                    ),
                },
              ]}
            />
          )}
          {ledger.rows.length > 0 && ledger.unassignedMxn !== 0 ? (
            <p className="m-0 max-w-prose text-sm text-fg-muted">
              {text.unassigned(formatMxn(ledger.unassignedMxn))}
            </p>
          ) : null}
          {paying === null ? null : (
            <PayDrawer
              row={paying}
              closes={ledger.closes}
              pay={pay}
              onDone={() => {
                setPaying(null);
                setNote({ kind: 'ok', text: text.paid });
                onPaid();
              }}
              onCancel={() => {
                setPaying(null);
              }}
            />
          )}
        </>
      )}
    </PaymentsSection>
  );
}

function Paid({ row }: { row: LedgerBalance }) {
  const paid = formatMxn(row.paidMxn);
  return (
    <span className="flex items-center gap-3">
      {row.owedMxn > 0 ? (
        <ProgressBar
          className="h-1.5 w-20"
          value={row.paidMxn}
          max={row.owedMxn}
          label={text.paidShare(ledgerName(row.name), paid, formatMxn(row.owedMxn))}
        />
      ) : null}
      {paid}
    </span>
  );
}

function PayDrawer({
  row,
  closes,
  pay,
  onDone,
  onCancel,
}: {
  row: LedgerBalance;
  closes: readonly LedgerClose[];
  pay: PayoutLedgerApi['recordPayout'];
  onDone: () => void;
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
    if (result.ok) onDone();
    else setError(actionError(result));
  };

  return (
    <SideDrawer
      open
      onClose={() => {
        if (!busy) onCancel();
      }}
      title={text.payTitle(name)}
      icon={Banknote}
      closeLabel={adminText.payments.close}
      footer={
        <div className="flex flex-col gap-3">
          {error ? (
            <p role="alert" className="m-0 text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" disabled={busy} onClick={onCancel}>
              {adminText.cancel}
            </Button>
            <Button
              disabled={busy || value === null || !dayOk || month === ''}
              aria-busy={busy}
              onClick={() => void confirm()}
            >
              {busy ? text.paying : text.payConfirm}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="m-0 text-sm text-fg-muted">{text.payBody(formatMxn(row.pendingMxn))}</p>
        <div className="grid items-start gap-4 sm:grid-cols-2">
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
            options={closes.map((close) => ({
              value: close.month,
              label: monthLabel(close.month),
            }))}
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
          label={text.receipt}
          hint={text.receiptHint}
          value={receipt}
          maxLength={300}
          autoComplete="off"
          onChange={(event) => {
            setReceipt(event.target.value);
          }}
        />
      </div>
    </SideDrawer>
  );
}
