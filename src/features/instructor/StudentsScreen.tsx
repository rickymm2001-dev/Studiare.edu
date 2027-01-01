// Mis alumnos (D1). Quién tiene acceso vigente a las materias del instructor y cuánto lleva. Solo el alias, nunca
// correo ni teléfono. El acceso de todos los cursos no entra, porque no es de una materia en particular. La lista se
// lee completa para poder buscar por alias, ordenarla y descargarla en CSV con lo mismo que se ve
import { Download } from 'lucide-react';
import { useState } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { INSTRUCTOR_PAGE_SIZE, STUDENTS_MAX } from '@/data/instructor/instructorApi';
import { downloadTextFile } from '../admin/downloadTextFile';
import { formatDateTime } from '../admin/format';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { DataTable, type DataColumn, type DataSort } from '@/ui/components/data-table';
import { SelectField, TextField } from '@/ui/components/field';
import { ProgressBar } from '@/ui/components/progress-bar';
import { Loaded } from './InstructorShared';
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

function AccessUntil({ until, now }: { until: string; now: number }) {
  const days = Math.floor((Date.parse(until) - now) / DAY_MS);
  return (
    <span className="inline-flex flex-wrap items-center gap-2 tabular-nums">
      {untilDay.format(new Date(until))}
      {days >= 0 && days <= ENDING_DAYS ? (
        <Badge variant="warning">{copy.daysLeft(days)}</Badge>
      ) : null}
    </span>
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
    cell: (row) => <AccessUntil until={row.accessUntil} now={now} />,
  },
];

export function StudentsScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const [subjectId, setSubjectId] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<DataSort | null>(null);
  const [now] = useState(() => Date.now());
  const subjects = useInstructorLoad(() => api.listSubjects(), 'subjects');
  const rows = useInstructorLoad(
    () => api.listAllStudents(subjectId === '' ? null : subjectId),
    `students-${subjectId}`,
  );

  const subjectFilter =
    subjects.state.status === 'ready' ? (
      <SelectField
        className="w-full sm:w-64"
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

  return (
    <div className="flex flex-col gap-3">
      <Loaded state={rows.state} reload={rows.reload} label={copy.loadingLabel}>
        {(list) => {
          if (list.rows.length === 0) {
            return (
              <>
                {subjectFilter}
                <p className="text-sm text-fg-muted">{copy.empty}</p>
              </>
            );
          }
          const all = labelStudents(list.rows, copy.sameAlias);
          const found = sorted(searchStudents(all, query), sort);
          const pages = Math.max(1, Math.ceil(found.length / INSTRUCTOR_PAGE_SIZE));
          const shownPage = Math.min(page, pages - 1);
          const shown = found.slice(
            shownPage * INSTRUCTOR_PAGE_SIZE,
            (shownPage + 1) * INSTRUCTOR_PAGE_SIZE,
          );
          return (
            <>
              <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                {subjectFilter}
                <TextField
                  type="search"
                  className="min-w-0 flex-1 basis-48 lg:max-w-64"
                  labelHidden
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
              </div>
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
                footer={
                  <>
                    <p role="status" className="m-0">
                      {copy.count(found.length, all.length)}
                    </p>
                    <PageButtons page={shownPage} full={shownPage < pages - 1} onPage={setPage} />
                  </>
                }
              />
              <div className="flex flex-col gap-1 px-1 text-sm text-fg-muted">
                {list.truncated ? <p className="m-0">{copy.truncated(STUDENTS_MAX)}</p> : null}
                <p className="m-0">{copy.exportHint}</p>
                <p className="m-0">{copy.note}</p>
              </div>
            </>
          );
        }}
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
