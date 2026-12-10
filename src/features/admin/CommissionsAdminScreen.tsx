// Comisiones (E2). Saldos por promotor, el borrador del corte de un mes, cerrarlo, registrar el pago de cada
// promotor y bajar el archivo para la transferencia. Las compras sin comisión se listan con su razón. Los
// porcentajes, los montos y los plazos viven en la base, aquí solo se muestran. Las funciones de la base piden
// admin y dispositivo activo por dentro. Nunca se guardan cuentas bancarias, solo la referencia del pago
import { useMemo, useState } from 'react';
import { commissionsApi, type CommissionsApi } from '@/data/admin/commissions/api';
import {
  COMMISSIONS_PAGE_SIZE,
  type CommissionCut,
  type CutLine,
} from '@/data/admin/commissions/commissionsApi';
import { buildTransferCsv } from '@/data/admin/commissions/transferCsv';
import { formatMxn } from '@/data/admin/courses/money';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextField, SelectField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice, Pager, Panel } from './CourseAdminShared';
import { showDate } from './courseAdminDates';
import { failureOf, failureText, text, useActionNote, useCourseAdminLoad } from './courseAdminState';
import { closedMonthOptions, monthLabel } from './commissionMonths';
import { downloadTextFile } from './downloadTextFile';

const copy = text.commissions;

const STATUS_VARIANT = { draft: 'warning', closed: 'neutral', paid: 'success', abandoned: 'warning' } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const nameOf = (line: { alias: string | null }): string => line.alias ?? copy.noAlias;

export function CommissionsAdminScreen({ api = commissionsApi }: { api?: CommissionsApi }) {
  const balances = useCourseAdminLoad(() => api.listBalances(), 'balances');
  const cuts = useCourseAdminLoad(() => api.listCuts(), 'cuts');
  const [selected, setSelected] = useState<string | null>(null);
  const [month, setMonth] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [skipPage, setSkipPage] = useState(0);
  const [retryOrder, setRetryOrder] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const skipped = useCourseAdminLoad(() => api.listSkipped(skipPage), String(skipPage));
  const { note, setNote } = useActionNote();
  const options = useMemo(() => closedMonthOptions(), []);
  const chosen = month === '' ? (options[0]?.value ?? '') : month;

  const refresh = () => {
    balances.reload();
    cuts.reload();
  };

  const draft = async () => {
    setDrafting(true);
    const result = await api.draftCut(chosen);
    setDrafting(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText(failureOf(result)) });
      return;
    }
    setNote({ kind: 'ok', text: copy.drafted });
    setSelected(result.value.cutId);
    refresh();
  };

  const retry = async () => {
    const orderId = retryOrder.trim();
    if (!UUID.test(orderId)) {
      setRetryError(copy.retryInvalid);
      return;
    }
    setRetryError(null);
    setRetrying(true);
    const result = await api.retryCommission(orderId);
    setRetrying(false);
    if (!result.ok) {
      setRetryError(failureText(failureOf(result)));
      return;
    }
    setRetryOrder('');
    setNote({ kind: 'ok', text: copy.retried(result.value.rowsAdded) });
    refresh();
    skipped.reload();
  };

  const selectedCut =
    cuts.state.status === 'ready' ? (cuts.state.value.find((cut) => cut.id === selected) ?? null) : null;

  return (
    <div className="flex flex-col gap-4">
      <Panel title={copy.balancesTitle} description={copy.balancesHint}>
        {balances.state.status === 'loading' ? <LoadingState /> : null}
        {balances.state.status === 'failed' ? (
          <FailureNotice failure={balances.state.failure} onRetry={balances.reload} />
        ) : null}
        {balances.state.status === 'ready' && balances.state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.balancesEmpty}</p>
        ) : null}
        {balances.state.status === 'ready' && balances.state.value.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">{copy.balancesTitle}</caption>
              <thead>
                <tr className="text-left text-fg-muted">
                  <th scope="col" className="py-2 pr-3">{copy.colPromoter}</th>
                  <th scope="col" className="py-2 pr-3">{copy.colStatus}</th>
                  <th scope="col" className="py-2 pr-3">{copy.colAvailable}</th>
                  <th scope="col" className="py-2 pr-3">{copy.colPending}</th>
                  <th scope="col" className="py-2 pr-3">{copy.colPaid}</th>
                  <th scope="col" className="py-2">{copy.colBalance}</th>
                </tr>
              </thead>
              <tbody>
                {balances.state.value.map((row) => (
                  <tr key={row.promoterId} className="border-t border-line align-top">
                    <td className="py-2 pr-3">
                      <span className="font-semibold">{nameOf(row)}</span>
                      <br />
                      <span className="text-fg-muted">{row.email}</span>
                    </td>
                    <td className="py-2 pr-3">
                      <Badge variant={row.active ? 'success' : 'neutral'}>
                        {row.active ? copy.active : copy.inactive}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3">{formatMxn(row.availableMxn)}</td>
                    <td className="py-2 pr-3">{formatMxn(row.pendingMxn)}</td>
                    <td className="py-2 pr-3">{formatMxn(row.paidMxn)}</td>
                    <td className="py-2 font-semibold">
                      {formatMxn(row.balanceMxn)}
                      {row.balanceMxn < 0 ? (
                        <span className="block text-xs font-normal text-fg-muted">{copy.carried}</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>

      <Panel title={copy.draftTitle} description={copy.draftHint}>
        <ActionNote note={note} />
        <SelectField
          label={copy.monthLabel}
          value={chosen}
          options={options}
          onChange={(event) => {
            setMonth(event.target.value);
          }}
        />
        <div>
          <Button disabled={drafting || chosen === ''} onClick={() => void draft()}>
            {drafting ? copy.drafting : copy.draftButton}
          </Button>
        </div>
      </Panel>

      <Panel title={copy.cutsTitle}>
        {cuts.state.status === 'loading' ? <LoadingState /> : null}
        {cuts.state.status === 'failed' ? (
          <FailureNotice failure={cuts.state.failure} onRetry={cuts.reload} />
        ) : null}
        {cuts.state.status === 'ready' && cuts.state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.cutsEmpty}</p>
        ) : null}
        {cuts.state.status === 'ready' && cuts.state.value.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">{copy.cutsTitle}</caption>
              <thead>
                <tr className="text-left text-fg-muted">
                  <th scope="col" className="py-2 pr-3">{copy.colMonth}</th>
                  <th scope="col" className="py-2 pr-3">{copy.colStatus}</th>
                  <th scope="col" className="py-2 pr-3">{copy.colPromoters}</th>
                  <th scope="col" className="py-2 pr-3">{copy.colTotal}</th>
                  <th scope="col" className="py-2 pr-3">{copy.colPaidTotal}</th>
                  <th scope="col" className="py-2">{copy.colActions}</th>
                </tr>
              </thead>
              <tbody>
                {cuts.state.value.map((cut) => (
                  <tr key={cut.id} className="border-t border-line">
                    <td className="py-2 pr-3 font-semibold">{monthLabel(cut.month)}</td>
                    <td className="py-2 pr-3">
                      <Badge variant={STATUS_VARIANT[cut.status]}>{copy.cutStatuses[cut.status]}</Badge>
                    </td>
                    <td className="py-2 pr-3">{cut.promoters}</td>
                    <td className="py-2 pr-3">{formatMxn(cut.payableMxn)}</td>
                    <td className="py-2 pr-3">{formatMxn(cut.paidMxn)}</td>
                    <td className="py-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={copy.openFor(monthLabel(cut.month))}
                        onClick={() => {
                          setSelected(cut.id);
                        }}
                      >
                        {copy.open}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>

      {selectedCut ? <CutDetail key={selectedCut.id} api={api} cut={selectedCut} onChanged={(message) => {
          setNote({ kind: 'ok', text: message });
          refresh();
        }} /> : null}

      <Panel title={copy.retryTitle} description={copy.retryHint}>
        <TextField
          label={copy.retryLabel}
          value={retryOrder}
          error={retryError}
          maxLength={40}
          onChange={(event) => {
            setRetryOrder(event.target.value);
          }}
        />
        <div>
          <Button disabled={retrying || retryOrder.trim() === ''} onClick={() => void retry()}>
            {retrying ? copy.retrying : copy.retryButton}
          </Button>
        </div>
      </Panel>

      <Panel title={copy.skippedTitle} description={copy.skippedHint}>
        {skipped.state.status === 'loading' ? <LoadingState /> : null}
        {skipped.state.status === 'failed' ? (
          <FailureNotice failure={skipped.state.failure} onRetry={skipped.reload} />
        ) : null}
        {skipped.state.status === 'ready' && skipped.state.value.rows.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.skippedEmpty}</p>
        ) : null}
        {skipped.state.status === 'ready' && skipped.state.value.rows.length > 0 ? (
          <>
            <ul aria-label={copy.skippedTitle} className="flex flex-col gap-2">
              {skipped.state.value.rows.map((row) => (
                <li key={row.orderId} className="flex flex-col gap-1 rounded-md border border-line p-3 text-sm">
                  <span className="font-semibold">{copy.skippedReasons[row.reason] ?? row.reason}</span>
                  <span className="text-fg-muted">
                    {showDate(row.createdAt)}. {nameOf(row)}
                  </span>
                </li>
              ))}
            </ul>
            <Pager
              page={skipPage}
              total={skipped.state.value.total}
              pageSize={COMMISSIONS_PAGE_SIZE}
              onPage={setSkipPage}
            />
          </>
        ) : null}
      </Panel>
    </div>
  );
}

type Pending = { kind: 'close' } | { kind: 'abandon' } | { kind: 'pay'; line: CutLine };

function CutDetail({
  api,
  cut,
  onChanged,
}: {
  api: CommissionsApi;
  cut: CommissionCut;
  onChanged: (message: string) => void;
}) {
  const lines = useCourseAdminLoad(() => api.listCutLines(cut.id), `${cut.id}-${cut.status}-${String(cut.paidMxn)}`);
  const [pending, setPending] = useState<Pending | null>(null);
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = monthLabel(cut.month);

  const finish = (message: string) => {
    setPending(null);
    setReference('');
    setError(null);
    onChanged(message);
  };

  const close = async () => {
    setBusy(true);
    const result = await api.closeCut(cut.id);
    setBusy(false);
    if (!result.ok) {
      setError(failureText(failureOf(result)));
      return;
    }
    finish(result.value.status === 'paid' ? copy.closedAndPaid : copy.closed);
  };

  const pay = async (line: CutLine) => {
    if (reference.trim() === '') {
      setError(copy.referenceRequired);
      return;
    }
    setBusy(true);
    const result = await api.recordPayout(cut.id, line.promoterId, reference.trim());
    setBusy(false);
    if (!result.ok) {
      setError(failureText(failureOf(result)));
      return;
    }
    finish(copy.paid);
  };

  const abandon = async () => {
    if (reference.trim().length < 3) {
      setError(copy.abandonNoteRequired);
      return;
    }
    setBusy(true);
    const result = await api.abandonCut(cut.id, reference.trim());
    setBusy(false);
    if (!result.ok) {
      setError(failureText(failureOf(result)));
      return;
    }
    finish(copy.abandoned);
  };

  const download = (rows: readonly CutLine[]) => {
    const csv = buildTransferCsv(
      rows
        .filter((row) => row.paidAt === null)
        .map((row) => ({
          name: nameOf(row),
          promoterId: row.promoterId,
          email: row.email ?? '',
          amountMxn: row.payableMxn,
        })),
      copy.csvHeader,
      copy.csvConcept(cut.month.slice(0, 7)),
    );
    downloadTextFile(copy.csvFile(cut.month.slice(0, 7)), csv, 'text/csv');
  };

  return (
    <Panel title={copy.linesTitle(label)}>
      {lines.state.status === 'loading' ? <LoadingState /> : null}
      {lines.state.status === 'failed' ? (
        <FailureNotice failure={lines.state.failure} onRetry={lines.reload} />
      ) : null}
      {lines.state.status === 'ready' && lines.state.value.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.linesEmpty}</p>
      ) : null}
      {lines.state.status === 'ready' && lines.state.value.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{copy.linesTitle(label)}</caption>
            <thead>
              <tr className="text-left text-fg-muted">
                <th scope="col" className="py-2 pr-3">{copy.colPromoter}</th>
                <th scope="col" className="py-2 pr-3">{copy.colAccrued}</th>
                <th scope="col" className="py-2 pr-3">{copy.colReversed}</th>
                <th scope="col" className="py-2 pr-3">{copy.colPreviousPaid}</th>
                <th scope="col" className="py-2 pr-3">{copy.colBalance}</th>
                <th scope="col" className="py-2 pr-3">{copy.colPayable}</th>
                <th scope="col" className="py-2">{copy.colActions}</th>
              </tr>
            </thead>
            <tbody>
              {lines.state.value.map((line) => (
                <tr key={line.promoterId} className="border-t border-line align-top">
                  <td className="py-2 pr-3 font-semibold">{nameOf(line)}</td>
                  <td className="py-2 pr-3">{formatMxn(line.accruedMxn)}</td>
                  <td className="py-2 pr-3">{formatMxn(line.reversedMxn)}</td>
                  <td className="py-2 pr-3">{formatMxn(line.previousPaidMxn)}</td>
                  <td className="py-2 pr-3">{formatMxn(line.balanceMxn)}</td>
                  <td className="py-2 pr-3 font-semibold">
                    {line.payableMxn > 0 ? formatMxn(line.payableMxn) : line.balanceMxn < 0 ? copy.carried : copy.nothingToPay}
                  </td>
                  <td className="py-2">
                    {line.paidAt ? (
                      <span className="text-fg-muted">
                        {copy.paidOn(showDate(line.paidAt))}
                        {line.reference ? `. ${line.reference}` : ''}
                      </span>
                    ) : cut.status === 'closed' && line.payableMxn > 0 ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={copy.payFor(nameOf(line))}
                        onClick={() => {
                          setError(null);
                          setReference('');
                          setPending({ kind: 'pay', line });
                        }}
                      >
                        {copy.payButton}
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {cut.status === 'draft' ? (
        <div>
          <Button
            onClick={() => {
              setError(null);
              setPending({ kind: 'close' });
            }}
          >
            {copy.closeButton}
          </Button>
        </div>
      ) : null}
      {cut.status === 'closed' && lines.state.status === 'ready' ? (
        <div className="flex flex-col items-start gap-1">
          <Button
            variant="secondary"
            onClick={() => {
              download(lines.state.status === 'ready' ? lines.state.value : []);
            }}
          >
            {copy.csvButton}
          </Button>
          <p className="text-sm text-fg-muted">{copy.csvHint}</p>
          <Button
            variant="secondary"
            onClick={() => {
              setError(null);
              setReference('');
              setPending({ kind: 'abandon' });
            }}
          >
            {copy.abandonButton}
          </Button>
        </div>
      ) : null}

      {pending?.kind === 'close' ? (
        <ConfirmPanel
          tone="primary"
          title={copy.closeTitle}
          body={copy.closeBody}
          confirmLabel={copy.closeConfirm}
          busy={busy}
          error={error}
          onConfirm={() => void close()}
          onCancel={() => {
            setPending(null);
          }}
        />
      ) : null}
      {pending?.kind === 'abandon' ? (
        <ConfirmPanel
          title={copy.abandonTitle}
          body={copy.abandonBody}
          confirmLabel={copy.abandonConfirm}
          busy={busy}
          error={error}
          onConfirm={() => void abandon()}
          onCancel={() => {
            setPending(null);
          }}
        >
          <TextField
            label={copy.abandonNoteLabel}
            value={reference}
            maxLength={500}
            onChange={(event) => {
              setReference(event.target.value);
            }}
          />
        </ConfirmPanel>
      ) : null}
      {pending?.kind === 'pay' ? (
        <ConfirmPanel
          tone="primary"
          title={copy.payTitle}
          body={copy.payBody(nameOf(pending.line), formatMxn(pending.line.payableMxn))}
          confirmLabel={copy.payConfirm}
          busy={busy}
          error={error}
          onConfirm={() => void pay(pending.line)}
          onCancel={() => {
            setPending(null);
          }}
        >
          <TextField
            label={copy.referenceLabel}
            hint={copy.referenceHint}
            value={reference}
            maxLength={120}
            onChange={(event) => {
              setReference(event.target.value);
            }}
          />
        </ConfirmPanel>
      ) : null}
    </Panel>
  );
}
