// Lo de los instructores en Pagos. Arriba el saldo de cada uno, después las regalías del mes, de lo cobrado con IVA a lo que
// le toca a cada quien, con el archivo para el contador y el cierre del mes que se ve, y al final lo que se consulta menos,
// cada cosa en su cajón. Los montos vienen calculados de la base
import { Download } from 'lucide-react';
import { useState } from 'react';
import { formatMxn } from '@/data/admin/courses/money';
import { payoutLedgerApi, type PayoutLedgerApi } from '@/data/admin/royalty/payoutLedger';
import {
  royaltyReportApi,
  SERVER_UPDATE_NEEDED,
  type RoyaltyReport,
  type RoyaltyReportApi,
} from '@/data/admin/royalty/royaltyReport';
import type { SalesInsightsApi } from '@/data/admin/sales/types';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { monthLabel } from '../commissionMonths';
import { ActionNote, FailureNotice } from '../CourseAdminShared';
import { text as adminText, useActionNote, useCourseAdminLoad } from '../courseAdminState';
import { downloadTextFile } from '../downloadTextFile';
import { AccessList } from '../payments/AccessList';
import { PaymentsSection } from '../payments/PaymentsSection';
import { RoyaltyDrawer } from '../payments/RoyaltyDrawer';
import { CloseMonth, LedgerBalances } from './PayoutLedger';
import { closeStateOf, whyNot } from './payoutLedgerView';
import { PayoutsDrawer } from './PayoutsDrawer';
import { ReportTable } from './ReportTable';
import { buildRoyaltyCsv, recentMonths } from './royaltyReportView';
import { TaxesDrawer } from './TaxesDrawer';

const text = royaltyTaxesText.report;

/** Dos años hacia atrás. Más atrás no hubo ventas en esta plataforma */
const MONTHS_BACK = 24;

export function RoyaltyReportCard({
  api = royaltyReportApi,
  ledgerApi = payoutLedgerApi,
  royaltyApi,
}: {
  api?: RoyaltyReportApi;
  ledgerApi?: PayoutLedgerApi;
  royaltyApi?: Pick<SalesInsightsApi, 'royalty' | 'saveRoyalty'>;
}) {
  const [months] = useState(() => recentMonths(MONTHS_BACK));
  const [month, setMonth] = useState(months[0] ?? '');
  const { state, reload } = useCourseAdminLoad(() => api.report(month), month);
  const ledger = useCourseAdminLoad(() => ledgerApi.balance(), 'ledger');
  const { note, setNote } = useActionNote();
  // Lo que se guarda en los cajones de abajo se dice junto a ellos, que es a donde regresa el foco
  const drawers = useActionNote();
  const [taxesOpen, setTaxesOpen] = useState(false);
  // Al cambiar de mes, lo que se ve es del mes anterior hasta que llega el nuevo. No se enseña con el nombre equivocado
  const report = state.status === 'ready' && state.value.month === month ? state.value : null;
  const failure = state.status === 'failed' ? state.failure : null;
  const unavailable = failure?.message === SERVER_UPDATE_NEEDED;
  const book = ledger.state.status === 'ready' ? ledger.state.value : null;
  const closing = book === null ? null : closeStateOf(book, month);
  const closed = closing?.kind === 'closed';

  return (
    <div className="flex flex-col gap-7">
      {unavailable ? null : (
        <LedgerBalances
          state={ledger.state}
          onRetry={ledger.reload}
          pay={(draft) => ledgerApi.recordPayout(draft)}
          onPaid={ledger.refresh}
        />
      )}

      <PaymentsSection
        besideSwitch={unavailable}
        title={text.title}
        // Por qué no se puede cerrar va junto a cómo está el mes, no bajo el botón
        hint={
          closing === null || closing.kind === 'open' || unavailable
            ? text.description
            : whyNot(closing)
        }
        badge={
          book === null || unavailable ? null : (
            <Badge variant={closed ? 'success' : 'neutral'}>
              {closed ? text.monthClosed : text.monthOpen}
            </Badge>
          )
        }
        actions={
          unavailable ? null : (
            <>
              <SelectField
                labelHidden
                label={text.month}
                value={month}
                options={months.map((value) => ({ value, label: monthLabel(value) }))}
                onChange={(event) => {
                  setNote(null);
                  drawers.setNote(null);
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
              {book === null || report === null ? null : (
                <CloseMonth
                  key={month}
                  ledger={book}
                  month={month}
                  close={(value) => ledgerApi.closeMonth(value)}
                  onDone={(message) => {
                    setNote({ kind: 'ok', text: message });
                    // Sin quitar de la pantalla lo que ya estaba, para no perder el lugar
                    ledger.refresh();
                  }}
                />
              )}
            </>
          )
        }
      >
        <ActionNote note={note} />
        {unavailable ? (
          <p role="status" className="m-0 rounded-lg bg-muted p-3 text-sm">
            {text.unavailable}
          </p>
        ) : (
          <>
            {failure ? (
              <FailureNotice failure={failure} onRetry={reload} />
            ) : report === null ? (
              <LoadingState />
            ) : (
              <Report
                report={report}
                onSetRate={() => {
                  setTaxesOpen(true);
                }}
              />
            )}
          </>
        )}
      </PaymentsSection>

      <div className="flex flex-col gap-3">
        <ActionNote note={drawers.note} />
        <AccessList label={adminText.payments.instructorsMore}>
          {failure ? null : (
            <TaxesDrawer
              history={report?.history ?? null}
              open={taxesOpen}
              setOpen={setTaxesOpen}
              save={(taxes, from) => api.saveTaxes(taxes, from)}
              onSaved={(message) => {
                drawers.setNote({ kind: 'ok', text: message });
                // Con Cargando a la vista, para que nadie lea los montos de la tasa anterior
                reload();
              }}
            />
          )}
          <RoyaltyDrawer
            {...(royaltyApi ? { api: royaltyApi } : {})}
            onSaved={(message) => {
              drawers.setNote({ kind: 'ok', text: message });
              if (!unavailable) reload();
            }}
          />
          {book === null || unavailable ? null : (
            <PayoutsDrawer
              payouts={book.payouts}
              voidPayout={(id, reason) => ledgerApi.voidPayout(id, reason)}
              onVoided={ledger.refresh}
            />
          )}
        </AccessList>
      </div>
    </div>
  );
}

function Report({ report, onSetRate }: { report: RoyaltyReport; onSetRate: () => void }) {
  const { rows, total, taxes, unassigned } = report;
  const nobody = text.nobody(
    rows.some((row) => row.instructorId === null) ? formatMxn(total.unassignedMxn) : null,
    unassigned,
  );
  // Sin tasa la cuenta saldría más alta de lo que es, así que no se enseña
  if (!taxes.configured) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {text.notConfigured}
        </p>
        <Button size="sm" className="min-h-touch sm:min-h-9" onClick={onSetRate}>
          {text.setRate}
        </Button>
      </div>
    );
  }
  return (
    <>
      {rows.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{text.empty}</p>
      ) : (
        <ReportTable report={report} />
      )}
      <div className="flex flex-col gap-1 text-sm text-fg-muted">
        <p className="m-0">
          {text.applied(taxes.ivaPct, taxes.since === null ? null : monthLabel(taxes.since))}
        </p>
        {nobody === '' ? null : <p className="m-0">{nobody}</p>}
      </div>
    </>
  );
}
