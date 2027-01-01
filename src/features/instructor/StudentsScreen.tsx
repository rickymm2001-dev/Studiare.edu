// Mis alumnos (D1). Quién tiene acceso vigente a las materias del instructor y cuánto lleva. Solo el alias, nunca
// correo ni teléfono. El acceso de todos los cursos no entra, porque no es de una materia en particular. La lista se
// lee completa para poder buscar por alias, ordenarla y descargarla en CSV con lo mismo que se ve. En el teléfono es una
// sola tarjeta con renglones, sin repetir en cada alumno el nombre de las columnas
import { Download, Search } from 'lucide-react';
import { useState } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { INSTRUCTOR_PAGE_SIZE, STUDENTS_MAX } from '@/data/instructor/instructorApi';
import { downloadTextFile } from '../admin/downloadTextFile';
import { formatDateTime } from '../admin/format';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { DataTable, type DataColumn, type DataSort } from '@/ui/components/data-table';
import { SelectField, TextField } from '@/ui/components/field';
import { ProgressBar } from '@/ui/components/progress-bar';
import { TABLE_QUERY } from '@/ui/components/result-table';
import { cn } from '@/ui/cn';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { TabControls } from '@/features/shared/panels/TabControls';
import { Loaded, toolbarField } from './InstructorShared';
import { text, useInstructorLoad } from './instructorState';
import { labelStudents, searchStudents, studentsCsv, type LabeledStudent } from './students';

const copy = text.students;
const DAY_MS = 86_400_000;
/** Desde cuántos días antes se avisa, como en los accesos por terminar del Resumen */
const ENDING_DAYS = 30;

const untilDay = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'America/Merida',
});

const ratio = (row: LabeledStudent) =>
  row.lessonsTotal > 0 ? row.lessonsDone / row.lessonsTotal : 0;

function sorted(rows: readonly LabeledStudent[], sort: DataSort | null): readonly LabeledStudent[] {
  if (!sort) return rows;
  const way = sort.direction === 'asc' ? 1 : -1;
  return [...rows].sort(
    (a, b) =>
      way *
      (sort.column === 'progress'
        ? ratio(a) - ratio(b)
        : Date.parse(a.accessUntil) - Date.parse(b.accessUntil)),
  );
}

/** Los mismos órdenes que dan los encabezados de la tabla, para el teléfono, donde no hay encabezados que tocar */
const SORTS: Readonly<Record<string, DataSort>> = {
  'progress-asc': { column: 'progress', direction: 'asc' },
  'progress-desc': { column: 'progress', direction: 'desc' },
  'until-asc': { column: 'until', direction: 'asc' },
  'until-desc': { column: 'until', direction: 'desc' },
};
const sortKey = (sort: DataSort | null) => (sort ? `${sort.column}-${sort.direction}` : '');

function EndingBadge({ until, now }: { until: string; now: number }) {
  const days = Math.floor((Date.parse(until) - now) / DAY_MS);
  return days >= 0 && days <= ENDING_DAYS ? (
    <Badge variant="warning">{copy.daysLeft(days)}</Badge>
  ) : null;
}

/** Los alumnos en el teléfono. El nombre y su fecha arriba, el curso debajo y al final cuánto lleva */
function StudentRows({ rows, now }: { rows: readonly LabeledStudent[]; now: number }) {
  return (
    <ul
      aria-label={copy.listLabel}
      className="m-0 flex list-none flex-col divide-y divide-line p-0 text-sm"
    >
      {rows.map((row) => (
        <li key={row.key} className="flex gap-3 px-4 py-3">
          <Avatar name={row.label} className="size-9 shrink-0 bg-primary-soft text-xs" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-base font-semibold break-all text-fg">{row.label}</span>
              <span className="shrink-0 text-fg-muted tabular-nums">
                {copy.until(untilDay.format(new Date(row.accessUntil)))}
              </span>
            </span>
            <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="min-w-0 break-words text-fg-muted">{row.subjectTitle}</span>
              <EndingBadge until={row.accessUntil} now={now} />
            </span>
            <span className="flex items-center gap-3 tabular-nums">
              <ProgressBar
                className="h-1.5 flex-1"
                value={row.lessonsDone}
                max={row.lessonsTotal}
                label={copy.progressLabel(row.label, row.lessonsDone, row.lessonsTotal)}
              />
              <strong className="shrink-0 text-fg">
                {copy.percent(row.lessonsDone, row.lessonsTotal)}
              </strong>
              <span className="shrink-0 text-fg-muted">
                {copy.progress(row.lessonsDone, row.lessonsTotal)}
              </span>
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

const columnsAt = (now: number): readonly DataColumn<LabeledStudent>[] => [
  {
    id: 'student',
    header: copy.colStudent,
    title: true,
    cell: (row) => (
      <span className="flex min-w-0 items-center gap-2.5">
        <Avatar name={row.label} className="size-8 shrink-0 bg-primary-soft text-xs" />
        <span className="break-all">{row.label}</span>
      </span>
    ),
  },
  { id: 'subject', header: copy.colSubject, cell: (row) => row.subjectTitle },
  {
    id: 'progress',
    header: copy.colProgress,
    sortable: true,
    cell: (row) => (
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
        <ProgressBar
          className="h-1.5 w-24 xl:w-40"
          value={row.lessonsDone}
          max={row.lessonsTotal}
          label={copy.progressLabel(row.label, row.lessonsDone, row.lessonsTotal)}
        />
        <strong className="w-11 text-right text-fg">
          {copy.percent(row.lessonsDone, row.lessonsTotal)}
        </strong>
        <span className="text-sm">{copy.progress(row.lessonsDone, row.lessonsTotal)}</span>
      </span>
    ),
  },
  {
    id: 'until',
    header: copy.colUntil,
    sortable: true,
    cell: (row) => (
      <span className="inline-flex flex-wrap items-center gap-2 tabular-nums">
        {untilDay.format(new Date(row.accessUntil))}
        <EndingBadge until={row.accessUntil} now={now} />
      </span>
    ),
  },
];

export function StudentsScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const [subjectId, setSubjectId] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<DataSort | null>(null);
  const [now] = useState(() => Date.now());
  const wide = useMediaQuery(TABLE_QUERY);
  const subjects = useInstructorLoad(() => api.listSubjects(), 'subjects');
  const rows = useInstructorLoad(
    () => api.listAllStudents(subjectId === '' ? null : subjectId),
    `students-${subjectId}`,
  );

  const subjectFilter =
    subjects.state.status === 'ready' ? (
      <SelectField
        className={cn('min-w-0 flex-1 basis-36 sm:w-56 sm:flex-none', toolbarField)}
        labelHidden
        label={copy.subjectFilter}
        value={subjectId}
        onChange={(event) => {
          setSubjectId(event.target.value);
          setPage(0);
        }}
        options={[
          { value: '', label: copy.allSubjects },
          ...subjects.state.value.map((s) => ({ value: s.id, label: s.title })),
        ]}
      />
    ) : null;

  const list = rows.state.status === 'ready' ? rows.state.value : null;
  const all = list ? labelStudents(list.rows, copy.sameAlias) : [];
  const found = sorted(searchStudents(all, query), sort);
  const pages = Math.max(1, Math.ceil(found.length / INSTRUCTOR_PAGE_SIZE));
  const shownPage = Math.min(page, pages - 1);
  const shown = found.slice(
    shownPage * INSTRUCTOR_PAGE_SIZE,
    (shownPage + 1) * INSTRUCTOR_PAGE_SIZE,
  );

  // Junto al curso, en el mismo renglón. La tabla ancha ya ordena desde sus encabezados
  const sortFilter =
    wide || all.length < 2 ? null : (
      <SelectField
        className={cn('min-w-0 flex-1 basis-36', toolbarField)}
        labelHidden
        label={copy.sortLabel}
        value={sortKey(sort)}
        onChange={(event) => {
          setSort(SORTS[event.target.value] ?? null);
          setPage(0);
        }}
        options={[
          { value: '', label: copy.sorts.none },
          { value: 'progress-asc', label: copy.sorts.lessDone },
          { value: 'progress-desc', label: copy.sorts.moreDone },
          { value: 'until-asc', label: copy.sorts.endsFirst },
          { value: 'until-desc', label: copy.sorts.endsLast },
        ]}
      />
    );

  const footer = (
    <>
      <p role="status" className="m-0">
        {copy.count(found.length, all.length)}
      </p>
      <PageButtons page={shownPage} full={shownPage < pages - 1} onPage={setPage} />
    </>
  );

  return (
    <div className="flex flex-col gap-3">
      {/* El filtro va fuera de la lectura. Con un curso vacío o con falla sigue ahí, y no pierde el foco */}
      <TabControls>
        {subjectFilter}
        {sortFilter}
        {all.length === 0 ? null : (
          <>
            <TextField
              type="search"
              className={cn('min-w-0 flex-1 basis-32 text-left lg:max-w-48', toolbarField)}
              labelHidden
              icon={<Search />}
              label={copy.searchLabel}
              placeholder={copy.searchPlaceholder}
              autoComplete="off"
              spellCheck={false}
              value={query}
              maxLength={80}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
            />
            <Button
              variant="secondary"
              disabled={found.length === 0}
              onClick={() => {
                downloadTextFile(
                  `${copy.exportFile}-${new Date().toISOString().slice(0, 10)}.csv`,
                  studentsCsv(found, {
                    columns: copy.exportColumns,
                    formatDate: formatDateTime,
                  }),
                  'text/csv',
                );
              }}
            >
              <Download aria-hidden />
              {copy.exportButton}
            </Button>
          </>
        )}
      </TabControls>
      <Loaded state={rows.state} reload={rows.reload} label={copy.loadingLabel}>
        {(value) =>
          value.rows.length === 0 ? (
            <p className="text-sm text-fg-muted">{copy.empty}</p>
          ) : (
            <>
              {wide ? (
                <DataTable
                  caption={copy.listLabel}
                  rows={shown}
                  rowKey={(row) => row.key}
                  columns={columnsAt(now)}
                  sort={sort}
                  onSort={(next) => {
                    setSort(next);
                    setPage(0);
                  }}
                  empty={copy.noMatches}
                  footer={footer}
                />
              ) : (
                <Card framed className="p-0">
                  {shown.length === 0 ? (
                    <p className="m-0 px-4 py-3 text-sm text-fg-muted">{copy.noMatches}</p>
                  ) : (
                    <StudentRows rows={shown} now={now} />
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-sm text-fg-muted">
                    {footer}
                  </div>
                </Card>
              )}
              <div className="flex flex-col gap-1 px-1 text-sm text-fg-muted">
                {value.truncated ? <p className="m-0">{copy.truncated(STUDENTS_MAX)}</p> : null}
                <p className="m-0">{copy.exportHint}</p>
                <p className="m-0">{copy.note}</p>
              </div>
            </>
          )
        }
      </Loaded>
    </div>
  );
}

/** Anterior y Siguiente cuando no se sabe el total. Siguiente existe si esta página vino llena */
export function PageButtons({
  page,
  full,
  onPage,
}: {
  page: number;
  full: boolean;
  onPage: (page: number) => void;
}) {
  if (page === 0 && !full) return null;
  return (
    <nav aria-label={text.pageOf(page + 1, page + 1)} className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        className="pointer-coarse:min-h-touch"
        disabled={page === 0}
        onClick={() => {
          onPage(page - 1);
        }}
      >
        {text.previous}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="pointer-coarse:min-h-touch"
        disabled={!full}
        onClick={() => {
          onPage(page + 1);
        }}
      >
        {text.next}
      </Button>
    </nav>
  );
}
