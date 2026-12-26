// Regalías del mes, una tarjeta de Ventas. De lo cobrado con IVA a lo que le toca a cada instructor, paso por paso, con el
// total de instructores, los cursos sin instructor aparte y el archivo para el contador. Los montos vienen calculados de la
// base. Abajo se guardan las tasas desde un mes, con confirmación, y se ve quién hizo cada cambio. Al final, Pagos a
// instructores, donde se cierra el mes que se ve y se anotan las transferencias
import { Download } from 'lucide-react';
import { useState } from 'react';
import { formatMxn } from '@/data/admin/courses/money';
import { payoutLedgerApi, type PayoutLedgerApi } from '@/data/admin/royalty/payoutLedger';
import {
  royaltyReportApi,
  SERVER_UPDATE_NEEDED,
  type RoyaltyReport,
  type RoyaltyReportApi,
  type RoyaltyTaxChange,
  type RoyaltyTaxes,
} from '@/data/admin/royalty/royaltyReport';
import { askSecondFactor } from '@/features/physician/secondFactor';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { ResultTable, type ResultColumn } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { monthLabel } from '../commissionMonths';
import { showDate } from '../courseAdminDates';
import { ActionNote, ConfirmPanel, FailureNotice, Panel } from '../CourseAdminShared';
import { failureOf, failureText, useActionNote, useCourseAdminLoad } from '../courseAdminState';
import { downloadTextFile } from '../downloadTextFile';
import { PayoutLedger } from './PayoutLedger';
import {
  buildRoyaltyCsv,
  comingMonths,
  MONEY_STEPS,
  readPct,
  recentMonths,
  reportLines,
  sameTaxes,
  taxesAt,
  type ReportLine,
} from './royaltyReportView';

const text = royaltyTaxesText.report;
const taxText = royaltyTaxesText.taxes;

/** Dos años hacia atrás. Más atrás no hubo ventas en esta plataforma */
const MONTHS_BACK = 24;
/** El mes de hoy y los doce que siguen, que es lo que acepta la base */
const MONTHS_AHEAD = 13;

export function RoyaltyReportCard({
  api = royaltyReportApi,
  ledgerApi = payoutLedgerApi,
}: {
  api?: RoyaltyReportApi;
  ledgerApi?: PayoutLedgerApi;
}) {
  const [months] = useState(() => recentMonths(MONTHS_BACK));
  const [month, setMonth] = useState(months[0] ?? '');
  const { state, reload } = useCourseAdminLoad(() => api.report(month), month);
  const { note, setNote } = useActionNote();
  // Al cambiar de mes, lo que se ve es del mes anterior hasta que llega el nuevo. No se enseña con el nombre equivocado
  const report = state.status === 'ready' && state.value.month === month ? state.value : null;
  const failure = state.status === 'failed' ? state.failure : null;

  return (
    <Panel title={text.title} description={text.description}>
      {failure?.message === SERVER_UPDATE_NEEDED ? (
        <p role="status" className="rounded-lg bg-muted p-3 text-sm">
          {text.unavailable}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <SelectField
              label={text.month}
              value={month}
              options={months.map((value) => ({ value, label: monthLabel(value) }))}
              onChange={(event) => {
                setNote(null);
                setMonth(event.target.value);
              }}
            />
            <Button
              variant="secondary"
              disabled={report === null || !report.taxes.configured || report.rows.length === 0}
              onClick={() => {
                if (report === null) return;
                downloadTextFile(text.csvFile(report.month), buildRoyaltyCsv(report), 'text/csv');
                setNote({ kind: 'ok', text: text.csvDone });
              }}
            >
              <Download aria-hidden />
              {text.csv}
            </Button>
          </div>
          <ActionNote note={note} />
          {failure ? (
            <FailureNotice failure={failure} onRetry={reload} />
          ) : report === null ? (
            <LoadingState />
          ) : (
            <>
              <ReportTable report={report} />
              <TaxesForm
                key={report.history.length}
                history={report.history}
                save={(taxes, from) => api.saveTaxes(taxes, from)}
                onSaved={(message) => {
                  setNote({ kind: 'ok', text: message });
                  // Con Cargando a la vista, para que nadie lea los montos de la tasa anterior
                  reload();
                }}
              />
              <PayoutLedger month={report.month} api={ledgerApi} />
            </>
          )}
        </>
      )}
    </Panel>
  );
}

const COLUMNS: readonly ResultColumn<ReportLine>[] = [
  {
    id: 'instructor',
    header: text.instructor,
    title: true,
    cell: (line) => (
      <>
        {line.name}
        {line.courses.length > 0 ? (
          <span className="block text-xs font-normal text-fg-muted">{line.courses.join(', ')}</span>
        ) : null}
      </>
    ),
  },
  {
    id: 'orders',
    header: royaltyTaxesText.steps.orders,
    align: 'right',
    cell: (line) => line.steps.orders,
  },
  ...MONEY_STEPS.map((step) => ({
    id: step.id,
    header: step.name,
    align: 'right' as const,
    className: 'whitespace-nowrap',
    cell: (line: ReportLine) => formatMxn(line.steps[step.id]),
  })),
];

function ReportTable({ report }: { report: RoyaltyReport }) {
  const { rows, total, taxes, unassigned } = report;
  // Sin tasa la cuenta saldría más alta de lo que es, así que no se enseña
  if (!taxes.configured) {
    return (
      <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
        {text.notConfigured}
      </p>
    );
  }
  return (
    <>
      <p className="text-sm font-semibold">
        {text.applied(taxes.ivaPct, taxes.since === null ? null : monthLabel(taxes.since))}
      </p>
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.empty}</p>
      ) : (
        <ResultTable
          caption={text.title}
          rows={reportLines(report)}
          rowKey={(line) => line.id}
          columns={COLUMNS}
        />
      )}
      <p className="text-sm text-fg-muted">{text.how(taxes.ivaPct)}</p>
      <p className="text-sm text-fg-muted">{text.withholdingNote}</p>
      {rows.some((row) => row.instructorId === null) ? (
        <p className="text-sm text-fg-muted">
          {text.unassignedMoney(formatMxn(total.unassignedMxn))}
        </p>
      ) : null}
      {unassigned.length > 0 ? (
        <p className="text-sm text-fg-muted">{text.unassignedCourses(unassigned)}</p>
      ) : null}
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
}: {
  history: readonly RoyaltyTaxChange[];
  save: RoyaltyReportApi['saveTaxes'];
  onSaved: (message: string) => void;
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
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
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
      if (result.reason === 'not_admin') askSecondFactor();
      setError(failureText(failureOf(result)));
      return;
    }
    setConfirming(false);
    onSaved(result.value ? taxText.saved : taxText.same);
  };

  return (
    <section
      aria-labelledby="regalias-tasas"
      className="flex flex-col gap-3 border-t border-line pt-4"
    >
      <div className="flex flex-col gap-1">
        <h3 id="regalias-tasas" className="m-0 text-base font-bold">
          {taxText.title}
        </h3>
        <p className="m-0 text-sm text-fg-muted">{taxText.hint}</p>
      </div>
      <div className="flex flex-wrap items-start gap-3">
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
          variant="secondary"
          className="self-start"
          disabled={typed === null || (saved !== null && sameTaxes(typed, saved))}
          onClick={() => {
            setConfirming(true);
          }}
        >
          {taxText.save}
        </Button>
      )}
      {history.length > 0 ? (
        <ul aria-label={taxText.history} className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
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
      ) : null}
    </section>
  );
}
