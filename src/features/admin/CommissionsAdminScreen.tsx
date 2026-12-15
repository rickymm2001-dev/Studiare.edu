// Promotores y comisiones (E2), un panel de Administración. Cada promotor con su comisión, sus alumnos y su saldo, el
// borrador del corte de un mes, cerrarlo, registrar el pago de cada
// promotor y bajar el archivo para la transferencia. Las compras sin comisión se listan con su razón. Los
// porcentajes, los montos y los plazos viven en la base, aquí solo se muestran. Las funciones de la base piden
// admin y dispositivo activo por dentro. Nunca se guardan cuentas bancarias, solo la referencia del pago
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useCloud } from '@/app/cloudState';
import { listPromoters } from '@/data/attribution/attribution';
import { commissionsApi, type CommissionsApi } from '@/data/admin/commissions/api';
import {
  COMMISSIONS_PAGE_SIZE,
  type CommissionCut,
  type CutLine,
} from '@/data/admin/commissions/commissionsApi';
import { buildTransferCsv } from '@/data/admin/commissions/transferCsv';
import { formatMxn } from '@/data/admin/courses/money';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { ResultTable } from '@/ui/components/result-table';
import { TextField, SelectField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice, Pager, Panel } from './CourseAdminShared';
import { showDate } from './courseAdminDates';
import {
  failureOf,
  failureText,
  text,
  useActionNote,
  useCourseAdminLoad,
} from './courseAdminState';
import { closedMonthOptions, monthLabel } from './commissionMonths';
import { AttributionList } from './AttributionList';
import { namingState } from './people/naming';
import { downloadTextFile } from './downloadTextFile';
import { useAdminQuery } from './useAdminQuery';

const copy = text.commissions;
const attribution = referralsLaneText.admin;

const STATUS_VARIANT = {
  draft: 'warning',
  closed: 'neutral',
  paid: 'success',
  abandoned: 'warning',
} as const;

const nameOf = (line: { alias: string | null }): string => line.alias ?? copy.noAlias;

export function CommissionsAdminScreen({ api = commissionsApi }: { api?: CommissionsApi }) {
  const balances = useCourseAdminLoad(() => api.listBalances(), 'balances');
  // Los porcentajes y cuántos alumnos trajo cada uno. Si esta lectura falla la tabla sale igual, sin esos dos datos
  const people = useAdminQuery(listPromoters, 'promoters');
  const promoters = new Map(
    people.state.status === 'ready' ? people.state.value.map((row) => [row.userId, row]) : [],
  );
  const cuts = useCourseAdminLoad(() => api.listCuts(), 'cuts');
  const [selected, setSelected] = useState<string | null>(null);
  const [month, setMonth] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [skipPage, setSkipPage] = useState(0);
  const skipped = useCourseAdminLoad(() => api.listSkipped(skipPage), String(skipPage));
  const { note, setNote } = useActionNote();
  // El aviso de un cierre o un pago vive aquí, porque al recargar los cortes el detalle se vuelve a armar, y se
  // pinta dentro del detalle
  const { note: cutNote, setNote: setCutNote } = useActionNote();
  const options = useMemo(() => closedMonthOptions(), []);
  const chosen = month === '' ? (options[0]?.value ?? '') : month;

  const recount = useRecount();
  const refresh = () => {
    balances.reload();
    cuts.reload();
    recount();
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
    setCutNote(null);
    setSelected(result.value.cutId);
    refresh();
  };

  const selectedCut =
    cuts.state.status === 'ready'
      ? (cuts.state.value.find((cut) => cut.id === selected) ?? null)
      : null;

  return (
    <div className="flex flex-col gap-5">
      <Panel title={copy.balancesTitle} description={copy.balancesHint}>
        {balances.state.status === 'loading' ? <LoadingState /> : null}
        {balances.state.status === 'failed' ? (
          <FailureNotice failure={balances.state.failure} onRetry={balances.reload} />
        ) : null}
        {balances.state.status === 'ready' && balances.state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.balancesEmpty}</p>
        ) : null}
        <div>
          <Button asChild variant="secondary">
            <Link to={panelsNav.paths.adminPeople} state={namingState('promoter')}>
              {copy.name}
            </Link>
          </Button>
        </div>
        {balances.state.status === 'ready' && balances.state.value.length > 0 ? (
          <ResultTable
            caption={copy.balancesTitle}
            rows={balances.state.value}
            rowKey={(row) => row.promoterId}
            columns={[
              {
                id: 'promoter',
                header: copy.colPromoter,
                title: true,
                cell: (row) => (
                  <>
                    <span className="font-semibold">{nameOf(row)}</span>
                    <br />
                    <span className="font-normal text-fg-muted">{row.email}</span>
                  </>
                ),
              },
              {
                id: 'status',
                header: copy.colStatus,
                cell: (row) => (
                  <Badge variant={row.active ? 'success' : 'neutral'}>
                    {row.active ? copy.active : copy.inactive}
                  </Badge>
                ),
              },
              {
                id: 'rates',
                header: copy.colRates,
                cell: (row) => {
                  const promoter = promoters.get(row.promoterId);
                  return promoter
                    ? copy.rates(
                        attribution.pct(promoter.directPct),
                        attribution.pct(promoter.secondPct),
                      )
                    : '';
                },
              },
              {
                id: 'students',
                header: attribution.columns.students,
                cell: (row) =>
                  promoters.get(row.promoterId)?.students.toLocaleString('es-MX') ?? '',
              },
              {
                id: 'available',
                header: copy.colAvailable,
                cell: (row) => formatMxn(row.availableMxn),
              },
              { id: 'pending', header: copy.colPending, cell: (row) => formatMxn(row.pendingMxn) },
              { id: 'paid', header: copy.colPaid, cell: (row) => formatMxn(row.paidMxn) },
              {
                id: 'balance',
                header: copy.colBalance,
                className: 'font-semibold',
                cell: (row) => (
                  <>
                    {formatMxn(row.balanceMxn)}
                    {row.balanceMxn < 0 ? (
                      <span className="block text-xs font-normal text-fg-muted">
                        {copy.carried}
                      </span>
                    ) : null}
                  </>
                ),
              },
            ]}
          />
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
          <ResultTable
            caption={copy.cutsTitle}
            rows={cuts.state.value}
            rowKey={(cut) => cut.id}
            columns={[
              {
                id: 'month',
                header: copy.colMonth,
                title: true,
                cell: (cut) => monthLabel(cut.month),
              },
              {
                id: 'status',
                header: copy.colStatus,
                cell: (cut) => (
                  <Badge variant={STATUS_VARIANT[cut.status]}>{copy.cutStatuses[cut.status]}</Badge>
                ),
              },
              { id: 'promoters', header: copy.colPromoters, cell: (cut) => cut.promoters },
              { id: 'total', header: copy.colTotal, cell: (cut) => formatMxn(cut.payableMxn) },
              { id: 'paidTotal', header: copy.colPaidTotal, cell: (cut) => formatMxn(cut.paidMxn) },
              {
                id: 'actions',
                header: copy.colActions,
                actions: true,
                cell: (cut) => (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={copy.openFor(monthLabel(cut.month))}
                    onClick={() => {
                      setCutNote(null);
                      setSelected(cut.id);
                    }}
                  >
                    {copy.open}
                  </Button>
                ),
              },
            ]}
          />
        ) : null}
      </Panel>

      {selectedCut ? (
        <CutDetail
          key={selectedCut.id}
          api={api}
          cut={selectedCut}
          note={cutNote}
          onChanged={(message) => {
            setCutNote({ kind: 'ok', text: message });
            refresh();
          }}
        />
      ) : null}

      <Disclosure lazy title={attribution.attributionTitle} summary={copy.attributionHint}>
        <AttributionList />
      </Disclosure>
      <Disclosure title={copy.skippedTitle} summary={copy.skippedHint}>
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
                <li
                  key={row.orderId}
                  className="flex flex-col gap-1 rounded-md border border-line p-3 text-sm"
                >
                  <span className="font-semibold">
                    {copy.skippedReasons[row.reason] ?? row.reason}
                  </span>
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
      </Disclosure>
    </div>
  );
}

type Pending = { kind: 'close' } | { kind: 'abandon' } | { kind: 'pay'; line: CutLine };

function CutDetail({
  api,
  cut,
  note,
  onChanged,
}: {
  api: CommissionsApi;
  cut: CommissionCut;
  note: { kind: 'ok' | 'error'; text: string } | null;
  onChanged: (message: string) => void;
}) {
  const lines = useCourseAdminLoad(
    () => api.listCutLines(cut.id),
    `${cut.id}-${cut.status}-${String(cut.paidMxn)}`,
  );
  const [pending, setPending] = useState<Pending | null>(null);
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Al elegir un corte la vista y el foco pasan al detalle, que si no queda abajo y sin avisar
  useEffect(() => {
    box.current?.focus();
  }, []);
  const label = monthLabel(cut.month);
  // El servidor no deja que un admin registre su propio pago. Aquí ni se ofrece
  const cloudState = useCloud((store) => store.state);
  const callerId = cloudState.status === 'linked' ? cloudState.identity.authId : null;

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
    <div ref={box} tabIndex={-1} className="outline-none">
      <Panel title={copy.linesTitle(label)}>
        <ActionNote note={note} />
        {lines.state.status === 'loading' ? <LoadingState /> : null}
        {lines.state.status === 'failed' ? (
          <FailureNotice failure={lines.state.failure} onRetry={lines.reload} />
        ) : null}
        {lines.state.status === 'ready' && lines.state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.linesEmpty}</p>
        ) : null}
        {lines.state.status === 'ready' && lines.state.value.length > 0 ? (
          <ResultTable
            caption={copy.linesTitle(label)}
            rows={lines.state.value}
            rowKey={(line) => line.promoterId}
            columns={[
              {
                id: 'promoter',
                header: copy.colPromoter,
                title: true,
                cell: (line) => nameOf(line),
              },
              {
                id: 'accrued',
                header: copy.colAccrued,
                cell: (line) => formatMxn(line.accruedMxn),
              },
              {
                id: 'reversed',
                header: copy.colReversed,
                cell: (line) => formatMxn(line.reversedMxn),
              },
              {
                id: 'previous',
                header: copy.colPreviousPaid,
                cell: (line) => formatMxn(line.previousPaidMxn),
              },
              {
                id: 'balance',
                header: copy.colBalance,
                cell: (line) => formatMxn(line.balanceMxn),
              },
              {
                id: 'payable',
                header: copy.colPayable,
                className: 'font-semibold',
                cell: (line) =>
                  line.payableMxn > 0
                    ? formatMxn(line.payableMxn)
                    : line.balanceMxn < 0
                      ? copy.carried
                      : copy.nothingToPay,
              },
              {
                id: 'actions',
                header: copy.colActions,
                actions: true,
                cell: (line) =>
                  line.paidAt ? (
                    <span className="text-fg-muted">
                      {copy.paidOn(showDate(line.paidAt))}
                      {line.reference ? `. ${line.reference}` : ''}
                    </span>
                  ) : cut.status === 'closed' && line.payableMxn > 0 ? (
                    line.promoterId === callerId ? (
                      <span className="text-fg-muted">{copy.ownPayment}</span>
                    ) : (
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
                    )
                  ) : null,
              },
            ]}
          />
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
    </div>
  );
}
