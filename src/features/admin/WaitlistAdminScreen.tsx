// Registro anticipado, en el panel de cursos del admin. Conteos por interés y por etapa, la tabla paginada, dar de baja
// un registro a petición de su titular y bajar todo en un CSV que se arma en el navegador con lo que devuelven las
// funciones de la base. Siempre disponible para el admin, con la bandera courseWaitlist prendida o no, porque ver
// quién se registró y dar de baja a alguien no deben depender de que la página pública esté abierta. Los datos son
// personales y no se mandan a ninguna parte
import { useState } from 'react';
import { waitlistAdminApi, type WaitlistAdminApi } from '@/data/waitlist/api';
import {
  WAITLIST_ADMIN_PAGE_SIZE,
  type WaitlistCounts,
  type WaitlistEntry,
} from '@/data/waitlist/waitlistAdmin';
import { WAITLIST_INTERESTS, WAITLIST_STAGES } from '@/data/waitlist/waitlist';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { Button } from '@/ui/components/button';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice, Pager, Panel } from './CourseAdminShared';
import { showDate, todayInMerida } from './courseAdminDates';
import { failureText, useActionNote, useCourseAdminLoad } from './courseAdminState';
import { downloadTextFile } from './downloadTextFile';
import { buildWaitlistCsv } from './waitlistCsv';

const copy = waitlistLaneText.admin;

/** Solo las respuestas que alguien dio. Una lista de ceros no dice nada */
function Counts({ counts }: { counts: WaitlistCounts }) {
  const interests = WAITLIST_INTERESTS.map((key) => ({
    key,
    label: waitlistLaneText.interests[key],
    n: counts.byInterest[key] ?? 0,
  }));
  const stages = [
    ...WAITLIST_STAGES.map((key) => ({
      key,
      label: waitlistLaneText.stages[key],
      n: counts.byStage[key] ?? 0,
    })),
    { key: 'none', label: copy.noStage, n: counts.byStage.none ?? 0 },
  ];
  return (
    <div aria-label={copy.countsLabel} role="group" className="flex flex-col gap-3">
      <p className="m-0 text-base font-semibold text-fg">{copy.total(counts.total)}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {[
          { title: copy.byInterest, rows: interests.filter((row) => row.n > 0) },
          { title: copy.byStage, rows: stages.filter((row) => row.n > 0) },
        ].map((group) => (
          <section key={group.title} aria-label={group.title} className="flex flex-col gap-1">
            <h3 className="m-0 text-sm font-bold text-fg">{group.title}</h3>
            <dl className="m-0 flex flex-col gap-1 text-sm">
              {group.rows.map((row) => (
                <div key={row.key} className="flex justify-between gap-3">
                  <dt className="text-fg-muted">{row.label}</dt>
                  <dd className="m-0 font-semibold text-fg">{row.n}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}

function EntriesTable({
  rows,
  onRemove,
  busy,
}: {
  rows: readonly WaitlistEntry[];
  onRemove: (row: WaitlistEntry) => void;
  busy: boolean;
}) {
  // Tabla desde 40rem y tarjetas en el teléfono, como las demás pantallas del panel
  return (
    <ResultTable
      caption={copy.tableLabel}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        { id: 'name', header: copy.cols.name, title: true, cell: (row) => row.name },
        { id: 'email', header: copy.cols.email, className: 'break-all', cell: (row) => row.email },
        { id: 'date', header: copy.cols.date, cell: (row) => showDate(row.createdAt) },
        { id: 'course', header: copy.cols.course, cell: (row) => row.slug },
        {
          id: 'interest',
          header: copy.cols.interest,
          cell: (row) => (
            <>
              {waitlistLaneText.interests[row.interest]}
              {row.interestOther ? (
                <span className="block break-words text-fg-muted">{row.interestOther}</span>
              ) : null}
            </>
          ),
        },
        {
          id: 'stage',
          header: copy.cols.stage,
          cell: (row) => (row.stage ? waitlistLaneText.stages[row.stage] : ''),
        },
        { id: 'semester', header: copy.cols.semester, cell: (row) => row.semester ?? '' },
        { id: 'university', header: copy.cols.university, cell: (row) => row.university ?? '' },
        {
          id: 'specialty',
          header: copy.cols.specialty,
          cell: (row) => (
            <>
              {row.specialty ? waitlistLaneText.specialties[row.specialty] : ''}
              {row.specialtyOther ? (
                <span className="block break-words text-fg-muted">{row.specialtyOther}</span>
              ) : null}
            </>
          ),
        },
        {
          id: 'invite',
          header: copy.cols.invite,
          className: 'break-all',
          cell: (row) => row.referralCode ?? '',
        },
        {
          id: 'offer',
          header: copy.cols.offer,
          cell: (row) => copy.offer(row.discountPct, row.discountDays),
        },
        {
          id: 'remove',
          header: copy.remove,
          actions: true,
          cell: (row) => (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              aria-label={`${copy.remove} ${row.email}`}
              onClick={() => {
                onRemove(row);
              }}
            >
              {copy.remove}
            </Button>
          ),
        },
      ]}
    />
  );
}

export function WaitlistAdminScreen({ api = waitlistAdminApi }: { api?: WaitlistAdminApi }) {
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const key = `${String(page)}-${String(version)}`;
  const counts = useCourseAdminLoad(() => api.counts(null), key);
  const rows = useCourseAdminLoad(() => api.list(null, page), key);
  const [removing, setRemoving] = useState<WaitlistEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const { note, setNote } = useActionNote();
  const recount = useRecount();

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    setError(null);
    const result = await api.remove(removing.id);
    setBusy(false);
    if (!result.ok) {
      setError(failureText({ reason: result.reason }));
      return;
    }
    setRemoving(null);
    setNote({ kind: 'ok', text: result.value ? copy.removed : copy.removeUnchanged });
    // Si se vació la última página, regresa a la anterior
    if (rows.state.status === 'ready' && rows.state.value.length === 1 && page > 0)
      setPage(page - 1);
    setVersion((value) => value + 1);
    recount();
  };

  const exportCsv = async () => {
    setExporting(true);
    setNote(null);
    const result = await api.listAll(null);
    setExporting(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText({ reason: result.reason }) });
      return;
    }
    downloadTextFile(copy.csvName(todayInMerida()), buildWaitlistCsv(result.value), 'text/csv');
    setNote({ kind: 'ok', text: copy.csvDone(result.value.length) });
  };

  const total = counts.state.status === 'ready' ? counts.state.value.total : 0;
  return (
    <Panel title={copy.title} {...(total > 0 ? { description: copy.description } : {})}>
      {total > 0 ? (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          disabled={exporting}
          onClick={() => void exportCsv()}
        >
          {exporting ? copy.csvBusy : copy.csv}
        </Button>
      ) : null}
      <ActionNote note={note} />
      {counts.state.status === 'failed' ? (
        <FailureNotice failure={counts.state.failure} onRetry={counts.reload} />
      ) : null}
      {counts.state.status === 'ready' && total > 0 ? <Counts counts={counts.state.value} /> : null}
      {removing ? (
        <ConfirmPanel
          title={copy.removeTitle}
          body={copy.removeBody(removing.email)}
          confirmLabel={copy.removeConfirm}
          busy={busy}
          error={error}
          onConfirm={() => void remove()}
          onCancel={() => {
            setRemoving(null);
            setError(null);
          }}
        />
      ) : null}
      {rows.state.status === 'loading' ? <LoadingState /> : null}
      {rows.state.status === 'failed' ? (
        <FailureNotice failure={rows.state.failure} onRetry={rows.reload} />
      ) : null}
      {rows.state.status === 'ready' && rows.state.value.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.empty}</p>
      ) : null}
      {rows.state.status === 'ready' && rows.state.value.length > 0 ? (
        <>
          <EntriesTable
            rows={rows.state.value}
            busy={busy}
            onRemove={(row) => {
              setRemoving(row);
              setError(null);
            }}
          />
          <Pager page={page} total={total} pageSize={WAITLIST_ADMIN_PAGE_SIZE} onPage={setPage} />
        </>
      ) : null}
    </Panel>
  );
}
