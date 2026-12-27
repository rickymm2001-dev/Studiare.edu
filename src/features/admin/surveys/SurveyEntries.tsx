// Las personas registradas en una encuesta. Se abre con un clic en su número de registros, con la lista por páginas, dar de
// baja a alguien que lo pida y bajar todo en un CSV que se arma en el navegador. Los datos son personales y no se mandan a
// ninguna parte
import { useEffect, useRef, useState } from 'react';
import type { WaitlistAdminApi } from '@/data/waitlist/api';
import { surveyOrigin } from '@/data/waitlist/surveyOrigin';
import { WAITLIST_ADMIN_PAGE_SIZE, type WaitlistEntry } from '@/data/waitlist/waitlistAdmin';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { ResultTable, type ResultColumn } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { showDate, todayInMerida } from '../courseAdminDates';
import { ActionNote, ConfirmPanel, FailureNotice, Pager } from '../CourseAdminShared';
import { failureText, useActionNote, useCourseAdminLoad } from '../courseAdminState';
import { downloadTextFile } from '../downloadTextFile';
import { RowAction } from '../RowAction';
import { buildWaitlistCsv } from '../waitlistCsv';

const copy = waitlistLaneText.admin;

/** Las columnas que casi siempre van vacías, solo si algún registro de la página trae el dato */
function optional(rows: readonly WaitlistEntry[]): ResultColumn<WaitlistEntry>[] {
  const all: (ResultColumn<WaitlistEntry> & { has: (row: WaitlistEntry) => boolean })[] = [
    {
      id: 'semester',
      header: copy.cols.semester,
      has: (row) => row.semester !== null,
      cell: (row) => row.semester ?? '',
    },
    {
      id: 'university',
      header: copy.cols.university,
      has: (row) => Boolean(row.university),
      cell: (row) => row.university ?? '',
    },
    {
      id: 'specialty',
      header: copy.cols.specialty,
      has: (row) => Boolean(row.specialty ?? row.specialtyOther),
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
      // Quién llegó desde la encuesta de exalumnos de Paco o desde la de Noé
      id: 'origin',
      header: copy.cols.origin,
      has: (row) => surveyOrigin(row.interest, row.interestOther) !== null,
      cell: (row) => {
        const origin = surveyOrigin(row.interest, row.interestOther);
        return origin ? <Badge variant="info">{copy.origins[origin]}</Badge> : '';
      },
    },
    {
      id: 'invite',
      header: copy.cols.invite,
      className: 'break-all',
      has: (row) => Boolean(row.referralCode),
      cell: (row) => row.referralCode ?? '',
    },
  ];
  return all.filter((column) => rows.some((row) => column.has(row)));
}

export function SurveyEntries({
  api,
  slug,
  title,
  total,
  onRemoved,
  onClose,
}: {
  api: Pick<WaitlistAdminApi, 'list' | 'listAll' | 'remove'>;
  slug: string;
  title: string;
  total: number;
  onRemoved: () => void;
  onClose: () => void;
}) {
  const [page, setPage] = useState(0);
  const rows = useCourseAdminLoad(() => api.list(slug, page), String(page));
  const [removing, setRemoving] = useState<WaitlistEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const { note, setNote } = useActionNote();
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, []);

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
    if (rows.state.status === 'ready' && rows.state.value.length === 1 && page > 0) {
      setPage(page - 1);
    } else rows.refresh();
    onRemoved();
  };

  const exportCsv = async () => {
    setExporting(true);
    setNote(null);
    const result = await api.listAll(slug);
    setExporting(false);
    if (!result.ok) {
      setNote({ kind: 'error', text: failureText({ reason: result.reason }) });
      return;
    }
    downloadTextFile(
      copy.csvName(slug, todayInMerida()),
      buildWaitlistCsv(result.value),
      'text/csv',
    );
    setNote({ kind: 'ok', text: copy.csvDone(result.value.length) });
  };

  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-label={copy.entriesTitle(title)}
      className="flex flex-col gap-3 rounded-lg border-[1.5px] border-line-strong bg-panel p-4 outline-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="m-0 text-base font-bold">{copy.entriesTitle(title)}</h3>
        <div className="flex flex-wrap gap-2">
          {total > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={exporting}
              onClick={() => void exportCsv()}
            >
              {exporting ? copy.csvBusy : copy.csv}
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={onClose}>
            {copy.closeEntries}
          </Button>
        </div>
      </div>
      {total > 0 ? <p className="m-0 text-sm text-fg-muted">{copy.description}</p> : null}
      <ActionNote note={note} />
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
        <p className="m-0 text-sm text-fg-muted">{copy.empty}</p>
      ) : null}
      {rows.state.status === 'ready' && rows.state.value.length > 0 ? (
        <>
          <ResultTable
            caption={copy.entriesTitle(title)}
            rows={rows.state.value}
            rowKey={(row) => row.id}
            columns={[
              { id: 'name', header: copy.cols.name, title: true, cell: (row) => row.name },
              {
                id: 'email',
                header: copy.cols.email,
                className: 'wrap-anywhere',
                cell: (row) => row.email,
              },
              { id: 'date', header: copy.cols.date, cell: (row) => showDate(row.createdAt) },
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
              // El formulario ya no pide semestre, universidad ni especialidad. Salen solo si algún registro los trae
              ...optional(rows.state.value),
              {
                id: 'offer',
                header: copy.cols.offer,
                cell: (row) => copy.offer(row.discountPct, row.discountDays),
              },
              {
                id: 'remove',
                header: copy.cols.actions,
                actions: true,
                cell: (row) => (
                  <RowAction
                    disabled={busy}
                    aria-label={`${copy.remove} ${row.email}`}
                    onClick={() => {
                      setRemoving(row);
                      setError(null);
                    }}
                  >
                    {copy.remove}
                  </RowAction>
                ),
              },
            ]}
          />
          <Pager page={page} total={total} pageSize={WAITLIST_ADMIN_PAGE_SIZE} onPage={setPage} />
        </>
      ) : null}
    </section>
  );
}
