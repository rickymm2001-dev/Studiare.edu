// Mis alumnos (D1). Quién tiene acceso vigente a las materias del instructor y cuánto lleva. Solo el alias, nunca
// correo ni teléfono. El acceso de todos los cursos no entra, porque no es de una materia en particular
import { useState } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { INSTRUCTOR_PAGE_SIZE } from '@/data/instructor/instructorApi';
import { formatDateTime } from '../admin/format';
import { SelectField } from '@/ui/components/field';
import { ProgressBar } from '@/ui/components/progress-bar';
import { Loaded, Panel } from './InstructorShared';
import { text, useInstructorLoad } from './instructorState';

const copy = text.students;

export function StudentsScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const [subjectId, setSubjectId] = useState('');
  const [page, setPage] = useState(0);
  const subjects = useInstructorLoad(() => api.listSubjects(), 'subjects');
  const rows = useInstructorLoad(
    () => api.listStudents({ subjectId: subjectId === '' ? null : subjectId, page }),
    `students-${subjectId}-${String(page)}`,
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
      <Loaded state={rows.state} reload={rows.reload} label={copy.title}>
        {(list) =>
          list.length === 0 && page === 0 ? (
            <p className="text-sm text-fg-muted">{copy.empty}</p>
          ) : (
            <>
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
                  {list.map((row) => (
                    <tr key={`${row.alias}-${row.subjectId}`} className="border-t border-line">
                      <th scope="row" className="py-2 pr-3 font-semibold">
                        {row.alias}
                      </th>
                      <td className="py-2 pr-3">{row.subjectTitle}</td>
                      <td className="py-2 pr-3">
                        <div className="flex min-w-32 flex-col gap-1">
                          <span>{copy.progress(row.lessonsDone, row.lessonsTotal)}</span>
                          <ProgressBar
                            value={row.lessonsDone}
                            max={row.lessonsTotal}
                            label={copy.progressLabel(row.alias, row.lessonsDone, row.lessonsTotal)}
                          />
                        </div>
                      </td>
                      <td className="py-2">{formatDateTime(row.accessUntil)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <PageButtons
                page={page}
                full={list.length === INSTRUCTOR_PAGE_SIZE}
                onPage={setPage}
              />
            </>
          )
        }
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
