// Los pagos a instructores ya anotados, en su cajón. Cada transferencia con su referencia y quién la anotó. Un pago no se
// borra. Si está mal se anula con su motivo, y eso agrega un renglón en negativo
import { ScrollText } from 'lucide-react';
import { useState } from 'react';
import { formatMxn } from '@/data/admin/courses/money';
import type { LedgerPayout, PayoutLedgerApi } from '@/data/admin/royalty/payoutLedger';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { TextField } from '@/ui/components/field';
import { ResultCards } from '@/ui/components/result-table';
import { SideDrawer } from '@/ui/components/side-drawer';
import { dayLabel, monthLabel } from '../commissionMonths';
import { showDate } from '../courseAdminDates';
import { ActionNote, ConfirmPanel } from '../CourseAdminShared';
import { text as adminText, useActionNote } from '../courseAdminState';
import { AccessRow } from '../payments/AccessList';
import { RowAction, RowActions } from '../RowAction';
import { statusTone } from '../tableStyles';
import { actionError } from './ledgerAction';
import { canVoid, ledgerName } from './payoutLedgerView';

const text = royaltyTaxesText.ledger;

export function PayoutsDrawer({
  payouts,
  voidPayout,
  onVoided,
}: {
  payouts: readonly LedgerPayout[];
  voidPayout: PayoutLedgerApi['voidPayout'];
  onVoided: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [voiding, setVoiding] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const { note, setNote } = useActionNote();
  return (
    <>
      <AccessRow
        icon={ScrollText}
        title={text.payoutsTitle}
        hint={text.payoutsHint}
        value={text.payoutsCount(payouts.length)}
        onOpen={() => {
          setNote(null);
          setOpen(true);
        }}
      />
      <SideDrawer
        open={open}
        onClose={() => {
          if (busy) return;
          // Con la confirmación a la vista, Escape la quita y no cierra el cajón
          if (voiding !== null) setVoiding(null);
          else setOpen(false);
        }}
        title={text.payoutsTitle}
        icon={ScrollText}
        closeLabel={adminText.payments.close}
      >
        <div className="flex flex-col gap-3">
          <ActionNote note={note} />
          {payouts.length === 0 ? (
            <p className="m-0 text-sm text-fg-muted">{text.payoutsEmpty}</p>
          ) : (
            <ResultCards
              caption={text.payoutsTitle}
              rows={payouts}
              rowKey={(payout) => String(payout.id)}
              detail={(payout) =>
                voiding === payout.id ? (
                  <VoidPanel
                    payout={payout}
                    voidPayout={voidPayout}
                    busy={busy}
                    setBusy={setBusy}
                    onDone={() => {
                      setVoiding(null);
                      setNote({ kind: 'ok', text: text.voidDone });
                      onVoided();
                    }}
                    onCancel={() => {
                      setVoiding(null);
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
                        <span className="block text-xs text-fg-muted">
                          {text.voids(payout.note)}
                        </span>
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
                            setNote(null);
                            setVoiding(payout.id);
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
      </SideDrawer>
    </>
  );
}

/** Lo que pide la base para anular, de 3 a 300 caracteres sin los espacios de las orillas */
const REASON_MIN = 3;
const REASON_MAX = 300;

function VoidPanel({
  payout,
  voidPayout,
  busy,
  setBusy,
  onDone,
  onCancel,
}: {
  payout: LedgerPayout;
  voidPayout: PayoutLedgerApi['voidPayout'];
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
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
    if (result.ok) onDone();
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
