// Las personas registradas en la encuesta elegida, con la lista por páginas, un buscador por nombre o correo, dar de baja a
// alguien que lo pida y bajar todo en un CSV que se arma en el navegador. Los datos son personales y no se mandan a
// ninguna parte
import { Search } from 'lucide-react';
import { useState } from 'react';
import type { WaitlistAdminApi } from '@/data/waitlist/api';
import { WAITLIST_ADMIN_PAGE_SIZE, type WaitlistEntry } from '@/data/waitlist/waitlistAdmin';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { showDate, todayInMerida } from '../courseAdminDates';
import { ActionNote, ConfirmPanel, FailureNotice, Pager } from '../CourseAdminShared';
import { failureText, useActionNote, useCourseAdminLoad } from '../courseAdminState';
import { downloadTextFile } from '../downloadTextFile';
import { RowAction } from '../RowAction';
import { buildWaitlistCsv } from '../waitlistCsv';

const copy = waitlistLaneText.admin;
const searchCopy = panelsLaneText.courseAdmin.surveys;
/** Cuántos registros se pintan al buscar. Con más, conviene escribir más letras */
const SEARCH_MAX = 50;
/** Mientras no se busca no se pide la lista entera, y su lectura se queda en camino */
const notYet = () => new Promise<never>(() => undefined);

const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Las columnas que casi siempre van vacías, solo si algún registro de la página trae el dato */
function optional(rows: readonly WaitlistEntry[]): DataColumn<WaitlistEntry>[] {
  const all: (DataColumn<WaitlistEntry> & { has: (row: WaitlistEntry) => boolean })[] = [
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
      has: (row) => row.origin !== null,
      cell: (row) => (row.origin ? <Badge variant="info">{copy.origins[row.origin]}</Badge> : ''),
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
}: {
  api: Pick<WaitlistAdminApi, 'list' | 'listAll' | 'remove'>;
  slug: string;
  title: string;
  total: number;
  onRemoved: () => void;
}) {
  const [page, setPage] = useState(0);
  const rows = useCourseAdminLoad(() => api.list(slug, page), String(page));
  const [removing, setRemoving] = useState<WaitlistEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const { note, setNote } = useActionNote();
  const [query, setQuery] = useState('');
  // Cada baja cambia la lista, así que la búsqueda se vuelve a leer
  const [removals, setRemovals] = useState(0);
  const searching = query.trim() !== '';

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
    setRemovals((before) => before + 1);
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

  const askRemove = (row: WaitlistEntry) => {
    setRemoving(row);
    setError(null);
  };

  // La búsqueda lee la lista entera una vez, al teclear la primera letra, y filtra en el navegador
  const all = useCourseAdminLoad(
    searching ? () => api.listAll(slug) : notYet,
    searching ? `buscar-${String(removals)}` : 'sin-buscar',
  );
  const source = searching ? all : rows;
  const wanted = plain(query);
  const found =
    source.state.status !== 'ready'
      ? []
      : searching
        ? source.state.value.filter(
            (row) => plain(row.name).includes(wanted) || row.email.toLowerCase().includes(wanted),
          )
        : source.state.value;
  const shown = searching ? found.slice(0, SEARCH_MAX) : found;

  return (
    <section aria-label={copy.entriesTitle(title)} className="flex min-w-0 flex-col gap-3">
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
      <DataTable
        caption={copy.entriesTitle(title)}
        rows={shown}
        rowKey={(row) => row.id}
        columns={columnsOf(shown, busy, askRemove)}
        // Con relative, los encabezados que solo oye el lector de pantalla no ensanchan la página
        className="relative"
        toolbar={
          <>
            {/* En el teléfono el título va en su propio renglón y debajo lo demás */}
            <h3 className="m-0 mr-auto text-lg font-bold max-sm:basis-full">
              {copy.entriesTitle(title)}
            </h3>
            {total > 0 ? (
              <>
                <TextField
                  type="search"
                  className="min-w-0 flex-1 basis-40 sm:max-w-64 [&_input]:min-h-10 [&_input]:text-sm max-sm:[&_input]:min-h-touch"
                  label={searchCopy.searchLabel}
                  labelHidden
                  icon={<Search aria-hidden />}
                  placeholder={searchCopy.searchPlaceholder}
                  autoComplete="off"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                  }}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  className="max-sm:min-h-touch"
                  disabled={exporting}
                  onClick={() => void exportCsv()}
                >
                  {exporting ? copy.csvBusy : copy.csv}
                </Button>
              </>
            ) : null}
          </>
        }
        empty={
          source.state.status === 'loading' ? (
            <LoadingState {...(searching ? { label: searchCopy.searchBusy } : {})} />
          ) : source.state.status === 'failed' ? (
            <FailureNotice failure={source.state.failure} onRetry={source.reload} />
          ) : searching ? (
            <p role="status" className="m-0 text-sm">
              {searchCopy.searchEmpty}
            </p>
          ) : (
            <p className="m-0 text-sm">{copy.empty}</p>
          )
        }
        footer={
          total > 0 ? (
            <>
              <p className="m-0 min-w-0 flex-1 basis-60">{copy.description}</p>
              {searching ? (
                shown.length > 0 ? (
                  <p role="status" className="m-0">
                    {searchCopy.found(found.length, shown.length)}
                  </p>
                ) : null
              ) : shown.length > 0 ? (
                <Pager
                  page={page}
                  total={total}
                  pageSize={WAITLIST_ADMIN_PAGE_SIZE}
                  onPage={setPage}
                />
              ) : null}
            </>
          ) : null
        }
      />
    </section>
  );
}

/** Con poco ancho, una fecha o una oferta se parte solo después de su coma y no palabra por palabra */
const byCommas = (value: string) => value.replace(/(?<!,) /g, '\u00a0');

const columnsOf = (
  rows: readonly WaitlistEntry[],
  busy: boolean,
  onRemove: (row: WaitlistEntry) => void,
): DataColumn<WaitlistEntry>[] => [
  {
    id: 'name',
    header: copy.cols.name,
    title: true,
    cell: (row) => (
      <>
        {/* El correo cabe entero en su renglón mientras no sea de los largos */}
        <span className="block sm:min-w-36">{row.name}</span>
        <span className="block text-sm font-normal wrap-anywhere text-fg-muted">{row.email}</span>
      </>
    ),
  },
  { id: 'date', header: copy.cols.date, cell: (row) => byCommas(showDate(row.createdAt)) },
  {
    id: 'interest',
    header: searchCopy.interestAndStage,
    cell: (row) => (
      <>
        {waitlistLaneText.interests[row.interest]}
        {row.interestOther ? (
          <span className="block break-words text-fg-muted">{row.interestOther}</span>
        ) : null}
        <span className="block text-sm">
          {row.stage ? waitlistLaneText.stages[row.stage] : copy.noStage}
        </span>
      </>
    ),
  },
  // El formulario ya no pide semestre, universidad ni especialidad. Salen solo si algún registro los trae
  ...optional(rows),
  {
    id: 'offer',
    header: copy.cols.offer,
    cell: (row) => byCommas(copy.offer(row.discountPct, row.discountDays)),
  },
  {
    id: 'remove',
    header: <span className="sr-only">{copy.cols.actions}</span>,
    actions: true,
    corner: true,
    align: 'right',
    cell: (row) => (
      <RowAction
        disabled={busy}
        aria-label={`${copy.remove} ${row.email}`}
        onClick={() => {
          onRemove(row);
        }}
      >
        {copy.remove}
      </RowAction>
    ),
  },
];
