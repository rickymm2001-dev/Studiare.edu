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
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { Button } from '@/ui/components/button';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice, Pager, Panel } from './CourseAdminShared';
import { showDate } from './courseAdminDates';
import { failureText, useActionNote, useCourseAdminLoad } from './courseAdminState';
import { downloadTextFile } from './downloadTextFile';
import { buildWaitlistCsv } from './waitlistCsv';

const copy = waitlistLaneText.admin;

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
          { title: copy.byInterest, rows: interests },
          { title: copy.byStage, rows: stages },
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
  return (
    <div className="overflow-x-auto">
      <table
        aria-label={copy.tableLabel}
        className="w-full min-w-[40rem] border-collapse text-left text-sm"
      >
        <thead>
          <tr className="border-b border-line text-fg-muted">
            <th scope="col" className="py-2 pr-3">
              {copy.cols.date}
            </th>
            <th scope="col" className="py-2 pr-3">
              {copy.cols.course}
            </th>
            <th scope="col" className="py-2 pr-3">
              {copy.cols.name}
            </th>
            <th scope="col" className="py-2 pr-3">
              {copy.cols.email}
            </th>
            <th scope="col" className="py-2 pr-3">
              {copy.cols.interest}
            </th>
            <th scope="col" className="py-2 pr-3">
              {copy.cols.stage}
            </th>
            <th scope="col" className="py-2 pr-3">
              {copy.cols.invite}
            </th>
            <th scope="col" className="py-2 pr-3">
              {copy.cols.offer}
            </th>
            <th scope="col" className="py-2">
              <span className="sr-only">{copy.remove}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-line align-top">
              <td className="py-2 pr-3">{showDate(row.createdAt)}</td>
              <td className="py-2 pr-3">{row.slug}</td>
              <td className="py-2 pr-3 break-words">{row.name}</td>
              <td className="py-2 pr-3 break-all">{row.email}</td>
              <td className="py-2 pr-3">
                {waitlistLaneText.interests[row.interest]}
                {row.interestOther ? (
                  <span className="block text-fg-muted break-words">{row.interestOther}</span>
                ) : null}
              </td>
              <td className="py-2 pr-3">{row.stage ? waitlistLaneText.stages[row.stage] : ''}</td>
              <td className="py-2 pr-3 break-all">{row.referralCode ?? ''}</td>
              <td className="py-2 pr-3">{copy.offer(row.discountPct, row.discountDays)}</td>
              <td className="py-2">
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
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
    const today = new Date().toISOString().slice(0, 10);
    downloadTextFile(copy.csvName(today), buildWaitlistCsv(result.value), 'text/csv');
    setNote({ kind: 'ok', text: copy.csvDone(result.value.length) });
  };

  const total = counts.state.status === 'ready' ? counts.state.value.total : 0;
  return (
    <Panel title={copy.title} description={copy.description}>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" disabled={exporting} onClick={() => void exportCsv()}>
          {exporting ? copy.csvBusy : copy.csv}
        </Button>
      </div>
      <ActionNote note={note} />
      {counts.state.status === 'failed' ? (
        <FailureNotice failure={counts.state.failure} onRetry={counts.reload} />
      ) : null}
      {counts.state.status === 'ready' ? <Counts counts={counts.state.value} /> : null}
      {removing ? (
        <ConfirmPanel
          title={copy.removeTitle}
          body={copy.removeBody}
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
