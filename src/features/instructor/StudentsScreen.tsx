// Mis alumnos (D1). Quién tiene acceso vigente a las materias del instructor y cuánto lleva. Solo el alias, nunca
// correo ni teléfono. El acceso de todos los cursos no entra, porque no es de una materia en particular. La lista se
// lee completa para poder buscar por alias y descargarla en CSV con lo mismo que se ve
import { useState } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { INSTRUCTOR_PAGE_SIZE, STUDENTS_MAX } from '@/data/instructor/instructorApi';
import { downloadTextFile } from '../admin/downloadTextFile';
import { formatDateTime } from '../admin/format';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { ProgressBar } from '@/ui/components/progress-bar';
import { Loaded, Panel } from './InstructorShared';
import { text, useInstructorLoad } from './instructorState';
import { labelStudents, searchStudents, studentsCsv } from './students';

const copy = text.students;

export function StudentsScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const [subjectId, setSubjectId] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const subjects = useInstructorLoad(() => api.listSubjects(), 'subjects');
  const rows = useInstructorLoad(
    () => api.listAllStudents(subjectId === '' ? null : subjectId),
    `students-${subjectId}`,
  );

  return (
    <Panel title={copy.title} description={copy.description}>
      {subjects.state.status === 'ready' ? (
        <SelectField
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
      ) : null}
      <Loaded state={rows.state} reload={rows.reload} label={copy.loadingLabel}>
        {(list) => {
          if (list.rows.length === 0) return <p className="text-sm text-fg-muted">{copy.empty}</p>;
          const all = labelStudents(list.rows, copy.sameAlias);
          const found = searchStudents(all, query);
          const pages = Math.max(1, Math.ceil(found.length / INSTRUCTOR_PAGE_SIZE));
          const shownPage = Math.min(page, pages - 1);
          const shown = found.slice(
            shownPage * INSTRUCTOR_PAGE_SIZE,
            (shownPage + 1) * INSTRUCTOR_PAGE_SIZE,
          );
          return (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <TextField
                  type="search"
                  className="min-w-0 flex-1 basis-56 sm:max-w-md"
                  label={copy.searchLabel}
                  hint={copy.searchHint}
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
                  {copy.exportButton}
                </Button>
              </div>
              <p className="text-sm text-fg-muted">{copy.exportHint}</p>
              <p role="status" className="text-sm font-semibold">
                {copy.count(found.length, all.length)}
              </p>
              {list.truncated ? (
                <p className="text-sm text-fg-muted">{copy.truncated(STUDENTS_MAX)}</p>
              ) : null}
              {found.length === 0 ? (
                <p className="text-sm text-fg-muted">{copy.noMatches}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table aria-label={copy.listLabel} className="w-full text-left text-sm">
                    <thead>
                      <tr className="text-fg-muted">
                        <th scope="col" className="py-2 pr-3">
                          {copy.colStudent}
                        </th>
                        <th scope="col" className="py-2 pr-3">
                          {copy.colSubject}
                        </th>
                        <th scope="col" className="py-2 pr-3">
                          {copy.colProgress}
                        </th>
                        <th scope="col" className="py-2">
                          {copy.colUntil}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((row) => (
                        <tr key={row.key} className="border-t border-line">
                          <th scope="row" className="py-2 pr-3 font-semibold">
                            {row.label}
                          </th>
                          <td className="py-2 pr-3">{row.subjectTitle}</td>
                          <td className="py-2 pr-3">
                            <div className="flex min-w-32 flex-col gap-1">
                              <span>{copy.progress(row.lessonsDone, row.lessonsTotal)}</span>
                              <ProgressBar
                                value={row.lessonsDone}
                                max={row.lessonsTotal}
                                label={copy.progressLabel(
                                  row.label,
                                  row.lessonsDone,
                                  row.lessonsTotal,
                                )}
                              />
                            </div>
                          </td>
                          <td className="py-2">{formatDateTime(row.accessUntil)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <PageButtons page={shownPage} full={shownPage < pages - 1} onPage={setPage} />
            </>
          );
        }}
      </Loaded>
      <p className="text-sm text-fg-muted">{copy.note}</p>
    </Panel>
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
    <nav aria-label={text.pageOf(page + 1, page + 1)} className="flex items-center gap-3">
      <button
        type="button"
        className="min-h-touch rounded-full border-[1.5px] border-line-strong px-4 font-semibold disabled:opacity-50"
        disabled={page === 0}
        onClick={() => {
          onPage(page - 1);
        }}
      >
        {text.previous}
      </button>
      <button
        type="button"
        className="min-h-touch rounded-full border-[1.5px] border-line-strong px-4 font-semibold disabled:opacity-50"
        disabled={!full}
        onClick={() => {
          onPage(page + 1);
        }}
      >
        {text.next}
      </button>
    </nav>
  );
}
