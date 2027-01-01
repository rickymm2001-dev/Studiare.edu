// Mis cursos (D1) en tarjetas, con sus filtros y su búsqueda. Cada tarjeta entera abre su curso. Crear uno pide solo el nombre
// y lleva a su página, donde se llena. Un administrador ve aquí los que da él, y los que crea quedan a su nombre
import { Plus } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode, type SyntheticEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { usePreferences } from '@/app/preferences';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import type { SubjectSummary } from '@/data/instructor/instructorApi';
import { isFeatureEnabled } from '@/config/featureFlags';
import { courseDeletionApi } from '@/data/courses/deletion/api';
import type { CourseDeletionApi } from '@/data/courses/deletion/types';
import { DeletionNotices } from '@/features/courseDeletion/InstructorDeletions';
import { useDeletions } from '@/features/courseDeletion/useDeletions';
import { defaultLoadCatalog, type LoadCatalog } from '@/features/store/loaders';
import { Button } from '@/ui/components/button';
import { useCardNesting } from '@/ui/components/cardNesting';
import { TextField } from '@/ui/components/field';
import { SegmentedControl } from '@/ui/components/segmented';
import { CourseCard } from './CourseCard';
import {
  asksCourseForm,
  courseFilters,
  firstToFill,
  searchCourses,
  type CourseFilter,
} from './courseList';
import { fromInstructor } from './courseOrigin';
import { courseDetails, studentsOf, type HomeCourse, type HomeStudents } from './home/homeData';
import { ActionNote, Loaded } from './InstructorShared';
import { failureOf, failureText, text, useActionNote, useInstructorLoad } from './instructorState';

const copy = text.subjects;
const NO_DETAILS: ReadonlyMap<string, HomeCourse> = new Map();

/** Las clases y los accesos de cada curso, que llegan después de la lista. Volver a leer no quita lo que ya se veía */
function useCourseDetails(
  api: InstructorApi,
  loadCatalog: LoadCatalog,
  subjects: readonly SubjectSummary[] | null,
) {
  const [details, setDetails] = useState(NO_DETAILS);
  const [students, setStudents] = useState<HomeStudents | null>(null);
  useEffect(() => {
    if (subjects === null || subjects.length === 0) return;
    let stopped = false;
    void courseDetails(api, subjects, loadCatalog).then(({ courses }) => {
      if (!stopped) setDetails(new Map(courses.map((course) => [course.id, course])));
    });
    // Si falla, la tarjeta sale sin los accesos
    void api
      .listAllStudents(null)
      .then((list) => {
        if (!stopped && list.ok) {
          setStudents(studentsOf(list.value.rows, list.value.truncated, new Date()));
        }
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, [api, loadCatalog, subjects]);
  return { details, students };
}

export function CoursesListPanel({
  api = instructorApi,
  deletion = courseDeletionApi,
  deletionEnabled = isFeatureEnabled('courseDeletion'),
  loadCatalog = defaultLoadCatalog,
}: {
  api?: InstructorApi;
  deletion?: CourseDeletionApi;
  /** Por omisión manda la bandera courseDeletion. Apagada no se pide nada */
  deletionEnabled?: boolean;
  /** De aquí sale si un curso publicado todavía no tiene precio */
  loadCatalog?: LoadCatalog;
}) {
  const visit = useCardNesting()?.visit ?? 0;
  const role = usePreferences((state) => state.role);
  const list = useInstructorLoad(() => api.listSubjects(), `subjects-${String(visit)}`);
  // Los avisos y las marcas de eliminar un curso. Si fallan, la lista sale igual sin ellos
  const deletions = useDeletions(deletionEnabled, () => deletion.mine(), `mine-${String(visit)}`);
  const subjects = list.state.status === 'ready' ? list.state.value : null;
  const { details, students } = useCourseDetails(api, loadCatalog, subjects);
  const { note, setNote } = useActionNote();
  const navigate = useNavigate();
  const location = useLocation();
  const [title, setTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<CourseFilter>('all');
  const [query, setQuery] = useState('');

  // Desde Resumen se llega con el formulario abierto. Una vez por navegación, para que Cancelar lo pueda cerrar
  const asked = asksCourseForm(location.state) ? location.key : null;
  const [answered, setAnswered] = useState<string | null>(null);
  if (asked !== null && asked !== answered) {
    setAnswered(asked);
    setCreating(true);
  }

  const create = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy || title.trim() === '') return;
    setBusy(true);
    const result = await api.createSubject(title.trim(), '');
    setBusy(false);
    // Al crearlo se va a su página, que ya dice el nombre y que es un borrador. Volver regresa aquí
    if (result.ok) void navigate(text.subjectPath(result.value), { state: fromInstructor });
    else setNote({ kind: 'error', text: failureText(failureOf(result)) });
  };

  // Con cursos ya hechos el formulario espera detrás de su botón. Sin ninguno es lo primero que hace falta
  const hasCourses = subjects !== null && subjects.length > 0;
  const form = (
    <form
      className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-4"
      onSubmit={(event) => void create(event)}
    >
      <TextField
        className="min-w-0 flex-1 basis-64 sm:max-w-md"
        label={copy.createTitle}
        autoFocus={creating}
        autoComplete="off"
        value={title}
        maxLength={120}
        onChange={(event) => {
          setTitle(event.target.value);
        }}
      />
      <Button type="submit" disabled={busy || title.trim() === ''}>
        {busy ? copy.creating : copy.createButton}
      </Button>
      {hasCourses ? (
        <Button
          variant="ghost"
          disabled={busy}
          type="button"
          onClick={() => {
            setCreating(false);
          }}
        >
          {copy.createCancel}
        </Button>
      ) : null}
      <p className="m-0 basis-full text-sm text-fg-muted">{copy.createHint}</p>
    </form>
  );

  return (
    <div className="flex flex-col gap-4">
      <DeletionNotices api={deletion} state={deletions.state} reload={deletions.reload} />
      <ActionNote note={note} />
      {creating && hasCourses ? form : null}
      <Loaded state={list.state} reload={list.reload} label={copy.loadingLabel}>
        {(courses) =>
          courses.length === 0 ? (
            <p className="m-0 text-fg-muted">{copy.empty}</p>
          ) : (
            <CourseGrid
              courses={courses}
              details={details}
              filter={filter}
              onFilter={setFilter}
              query={query}
              onQuery={setQuery}
              onCreate={
                creating
                  ? null
                  : () => {
                      setCreating(true);
                    }
              }
            >
              {(course, fill) => (
                <CourseCard
                  key={course.id}
                  subject={course}
                  detail={details.get(course.id)}
                  students={
                    students
                      ? {
                          count:
                            students.byCourse.find(({ id }) => id === course.id)?.students ?? 0,
                          more: students.more,
                        }
                      : null
                  }
                  fill={fill}
                  api={api}
                  deletion={deletion}
                  deletions={deletions.state}
                  canRequestDeletion={role !== 'admin' && role !== 'owner'}
                  onChanged={(said) => {
                    setNote({ kind: 'ok', text: said });
                    list.reload();
                  }}
                  onDeletionChanged={(said) => {
                    setNote({ kind: 'ok', text: said });
                    deletions.reload();
                  }}
                />
              )}
            </CourseGrid>
          )
        }
      </Loaded>
      {list.state.status === 'loading' || hasCourses ? null : form}
    </div>
  );
}

function CourseGrid({
  courses,
  details,
  filter,
  onFilter,
  query,
  onQuery,
  onCreate,
  children,
}: {
  courses: readonly SubjectSummary[];
  details: ReadonlyMap<string, HomeCourse>;
  filter: CourseFilter;
  onFilter: (filter: CourseFilter) => void;
  query: string;
  onQuery: (query: string) => void;
  /** null con el formulario ya abierto */
  onCreate: (() => void) | null;
  children: (course: SubjectSummary, fill: boolean) => ReactNode;
}) {
  const filters = useMemo(() => courseFilters(courses), [courses]);
  // En espera se va cuando ya no hay ninguno. El filtro elegido no se queda apuntando a algo que no sale
  const chosen = filters.some(({ id }) => id === filter) ? filter : 'all';
  const shown = searchCourses(courses, chosen, query);
  const first = firstToFill(shown, details);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          label={copy.filterLabel}
          value={chosen}
          onChange={onFilter}
          itemClassName="gap-2 max-lg:min-h-touch"
          options={filters.map(({ id, count }) => ({
            value: id,
            label: (
              <>
                {copy.filters[id]} <span className="text-fg-muted tabular-nums">{count}</span>
              </>
            ),
          }))}
        />
        <TextField
          type="search"
          className="min-w-0 flex-1 basis-48 sm:ml-auto sm:max-w-64"
          label={copy.searchLabel}
          labelHidden
          placeholder={copy.searchLabel}
          autoComplete="off"
          value={query}
          onChange={(event) => {
            onQuery(event.target.value);
          }}
        />
        {onCreate ? (
          <Button variant="secondary" onClick={onCreate}>
            <Plus aria-hidden />
            {copy.newButton}
          </Button>
        ) : null}
      </div>
      <p role="status" className="sr-only">
        {chosen === 'all' && query.trim() === '' ? '' : copy.found(shown.length)}
      </p>
      {shown.length === 0 ? (
        <div className="flex flex-col items-start gap-3 py-4">
          <p className="m-0 text-fg-muted">{copy.noResults}</p>
          <Button
            variant="secondary"
            size="sm"
            className="max-lg:min-h-touch"
            onClick={() => {
              onFilter('all');
              onQuery('');
            }}
          >
            {copy.clear}
          </Button>
        </div>
      ) : (
        <ul
          aria-label={copy.listLabel}
          className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 xl:grid-cols-3"
        >
          {shown.map((course) => children(course, course.id === first))}
        </ul>
      )}
    </>
  );
}
