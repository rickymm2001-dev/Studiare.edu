// Las tasas del reporte, en su cajón de Pagos. Se guardan desde un mes, con confirmación, y abajo se ve quién hizo cada
// cambio. Las retenciones solo informan. Ninguna tasa vive en el código
import { ReceiptText } from 'lucide-react';
import { useState } from 'react';
import type {
  RoyaltyReportApi,
  RoyaltyTaxChange,
  RoyaltyTaxes,
} from '@/data/admin/royalty/royaltyReport';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { SideDrawer } from '@/ui/components/side-drawer';
import { LoadingState } from '@/ui/states/states';
import { monthLabel } from '../commissionMonths';
import { showDate } from '../courseAdminDates';
import { ConfirmPanel } from '../CourseAdminShared';
import { text as adminText } from '../courseAdminState';
import { AccessRow } from '../payments/AccessList';
import { actionError } from './ledgerAction';
import { comingMonths, readPct, sameTaxes, taxesAt } from './royaltyReportView';

const taxText = royaltyTaxesText.taxes;

/** El mes de hoy y los doce que siguen, que es lo que acepta la base */
const MONTHS_AHEAD = 13;

/** El renglón que dice las tasas de hoy y el cajón donde se cambian */
export function TaxesDrawer({
  history,
  open,
  setOpen,
  save,
  onSaved,
}: {
  /** null mientras se lee */
  history: readonly RoyaltyTaxChange[] | null;
  open: boolean;
  setOpen: (open: boolean) => void;
  save: RoyaltyReportApi['saveTaxes'];
  onSaved: (message: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = history === null ? null : taxesAt(history, comingMonths(1)[0] ?? '');
  return (
    <>
      <AccessRow
        icon={ReceiptText}
        title={taxText.title}
        note={
          now
            ? taxText.ratesNow(now.ivaPct, now.isrWithholdingPct, now.ivaWithholdingPct)
            : taxText.short
        }
        onOpen={() => {
          setOpen(true);
        }}
      />
      <SideDrawer
        open={open}
        onClose={() => {
          if (busy) return;
          // Con la confirmación a la vista, Escape regresa a los campos y no cierra el cajón
          if (confirming) setConfirming(false);
          else setOpen(false);
        }}
        title={taxText.title}
        icon={ReceiptText}
        closeLabel={adminText.payments.close}
      >
        {history === null ? (
          <LoadingState />
        ) : (
          <TaxesForm
            history={history}
            save={save}
            onSaved={(message) => {
              setOpen(false);
              onSaved(message);
            }}
            confirming={confirming}
            setConfirming={setConfirming}
            busy={busy}
            setBusy={setBusy}
          />
        )}
      </SideDrawer>
    </>
  );
}

type Draft = Record<keyof RoyaltyTaxes, string>;

const FIELDS = [
  { id: 'ivaPct', label: taxText.iva },
  { id: 'isrWithholdingPct', label: taxText.isrWithholding },
  { id: 'ivaWithholdingPct', label: taxText.ivaWithholding },
] as const satisfies readonly { id: keyof RoyaltyTaxes; label: string }[];

function TaxesForm({
  history,
  save,
  onSaved,
  confirming,
  setConfirming,
  busy,
  setBusy,
}: {
  history: readonly RoyaltyTaxChange[];
  save: RoyaltyReportApi['saveTaxes'];
  onSaved: (message: string) => void;
  confirming: boolean;
  setConfirming: (value: boolean) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const [months] = useState(() => comingMonths(MONTHS_AHEAD));
  const [from, setFrom] = useState(months[0] ?? '');
  // null es que ese mes no tiene ninguna tasa, así que guardar lo mismo que se ve sí es un cambio
  const saved = taxesAt(history, from);
  const [draft, setDraft] = useState<Draft>({
    ivaPct: String(saved?.ivaPct ?? 0),
    isrWithholdingPct: String(saved?.isrWithholdingPct ?? 0),
    ivaWithholdingPct: String(saved?.ivaWithholdingPct ?? 0),
  });
  const [error, setError] = useState<string | null>(null);

  const ivaPct = readPct(draft.ivaPct);
  const isrWithholdingPct = readPct(draft.isrWithholdingPct);
  const ivaWithholdingPct = readPct(draft.ivaWithholdingPct);
  const typed: RoyaltyTaxes | null =
    ivaPct === null || isrWithholdingPct === null || ivaWithholdingPct === null
      ? null
      : { ivaPct, isrWithholdingPct, ivaWithholdingPct };

  const confirm = async () => {
    if (typed === null) return;
    setBusy(true);
    setError(null);
    const result = await save(typed, from);
    setBusy(false);
    if (!result.ok) {
      setError(actionError(result));
      return;
    }
    setConfirming(false);
    onSaved(result.value ? taxText.saved : taxText.same);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 text-sm text-fg-muted">
        <p className="m-0">{`${taxText.hint} ${taxText.cashOnly}`}</p>
        <p className="m-0">{taxText.withholdingNote}</p>
      </div>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <SelectField
          label={taxText.from}
          value={from}
          disabled={busy || confirming}
          options={months.map((value) => ({ value, label: monthLabel(value) }))}
          onChange={(event) => {
            setError(null);
            setFrom(event.target.value);
          }}
        />
        {FIELDS.map((field) => (
          <TextField
            key={field.id}
            label={field.label}
            value={draft[field.id]}
            inputMode="decimal"
            autoComplete="off"
            maxLength={7}
            disabled={busy || confirming}
            error={readPct(draft[field.id]) === null ? taxText.invalid : null}
            onChange={(event) => {
              setError(null);
              setDraft((current) => ({ ...current, [field.id]: event.target.value }));
            }}
          />
        ))}
      </div>
      {confirming ? (
        <ConfirmPanel
          title={taxText.confirmTitle}
          body={taxText.confirmBody(monthLabel(from))}
          confirmLabel={busy ? taxText.saving : taxText.confirm}
          tone="primary"
          busy={busy}
          error={error}
          onConfirm={() => void confirm()}
          onCancel={() => {
            setConfirming(false);
            setError(null);
          }}
        />
      ) : (
        <Button
          className="self-start"
          disabled={typed === null || (saved !== null && sameTaxes(typed, saved))}
          onClick={() => {
            // Con Escape se sale de la confirmación sin pasar por Cancelar, y la falla anterior seguiría aquí
            setError(null);
            setConfirming(true);
          }}
        >
          {taxText.save}
        </Button>
      )}
      {history.length > 0 ? (
        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <h3 className="m-0 text-base font-bold">{taxText.history}</h3>
          <ul
            aria-label={taxText.history}
            className="m-0 flex list-none flex-col gap-2 p-0 text-sm"
          >
            {history.map((change, index) => (
              <li key={history.length - index} className="flex flex-col">
                <span>
                  <b>{taxText.since(change.since === null ? null : monthLabel(change.since))}</b>{' '}
                  {taxText.rates(change.ivaPct, change.isrWithholdingPct, change.ivaWithholdingPct)}
                </span>
                <span className="text-xs text-fg-muted">
                  {taxText.savedBy(change.changedBy, showDate(change.changedAt))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
