// La tienda de cursos (/cursos y /cursos/:materia). Desde el 17 de diciembre de 2026 la tienda y la ficha del curso son
// una sola pantalla, con el borrador que aprobó Ricardo. Arriba el título, y a su derecha, a la altura del texto, el
// buscador, el conteo y el orden. Abajo, a la izquierda la lista de cursos y a la derecha la ficha del curso elegido con
// su temario y la caja Tu carrito. En /cursos se ve el primer curso de la lista. Cada curso conserva su dirección, para
// que los enlaces compartidos sigan llegando. El estado de la lista vive en la dirección (?q= y ?orden=). El filtro
// ?materia= de antes lleva a la ficha de ese curso. En el teléfono va en una columna, con la lista en una fila que se
// desliza. Los precios salen de la vitrina, nunca del código
import { ChevronDown, Lock, Search, Zap } from 'lucide-react';
import { useCallback, useId, useMemo } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { findSubject } from '@/data/catalog/storeCatalog';
import { useDocumentHead } from '@/features/blog/useDocumentHead';
import { COURSE_SORTS, parseSort } from '@/features/catalog/model';
import {
  defaultLoadAccess,
  defaultLoadCatalog,
  type LoadAccess,
  type LoadCatalog,
} from '@/features/store/loaders';
import { LoadFailed } from '@/features/store/parts';
import { coursePath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { useStoreData } from '@/features/store/useStoreData';
import { defaultLoadUpcoming, type LoadUpcoming } from '@/features/waitlist/loaders';
import { useUpcomingCourses } from '@/features/waitlist/useUpcomingCourses';
import { t } from '@/i18n/es-MX';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { Skeleton } from '@/ui/components/skeleton';
import { EmptyState } from '@/ui/states/states';
import {
  filterCatalogCourses,
  filterUpcoming,
  listCatalogCourses,
  sortCatalogCourses,
} from './CourseCatalogModel';
import { defaultLoadQuizScopes, type LoadQuizScopes } from './CourseCatalogQuizzes';
import { CourseCatalogTree } from './CourseCatalogTree';
import { CourseScreen, type CourseScreenProps } from './CourseScreen';
import { catalogHead, courseHead } from './courseSeo';

/** Los textos de buscador, orden y estados son los del catálogo de hoy. Lo nuevo vive en su carril */
const shared = t.lanes.catalog.catalog;
const text = courseCatalogLaneText;

/** Lo que la ficha recibe aparte de la vitrina. Se pasa en pruebas */
export type CourseCatalogDetailProps = Omit<
  CourseScreenProps,
  'loadCatalog' | 'loadAccess' | 'now' | 'subjectSlug' | 'embedded'
>;

export interface CourseCatalogScreenProps {
  loadCatalog?: LoadCatalog;
  loadAccess?: LoadAccess;
  /** Se pasan en pruebas. Por omisión leen del servidor los cursos próximos y de qué cuelga cada cuestionario */
  loadUpcoming?: LoadUpcoming;
  loadQuizScopes?: LoadQuizScopes;
  now?: () => Date;
  /** El curso de la dirección (/cursos/:materia). Sin él se ve el primero de la lista */
  subjectSlug?: string;
  detail?: CourseCatalogDetailProps;
}

/** El renglón de 18 px bajo el título, con el interlineado de la lámina */
const lead = 'm-0 text-[1.125rem] leading-[2.025rem] text-fg-muted';

export function CourseCatalogScreen({
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  loadUpcoming = defaultLoadUpcoming,
  loadQuizScopes = defaultLoadQuizScopes,
  now = () => new Date(),
  subjectSlug,
  detail,
}: CourseCatalogScreenProps) {
  const [params, setParams] = useSearchParams();
  const { state, retry } = useStoreData(loadCatalog, loadAccess);
  const upcomingAll = useUpcomingCourses(loadUpcoming);
  const quizzes = useLoaded(loadQuizScopes).state;
  const listId = useId();
  const query = params.get('q') ?? '';
  const sort = parseSort(params.get('orden'));
  const legacySubject = params.get('materia');

  const catalog = state.status === 'ready' ? state.value.catalog : null;
  const access = state.status === 'ready' ? state.value.access : null;
  const quizScopes = quizzes.status === 'ready' ? quizzes.value : null;
  const courses = useMemo(
    () => (catalog ? listCatalogCourses(catalog, quizScopes) : []),
    [catalog, quizScopes],
  );
  const shown = useMemo(
    () => sortCatalogCourses(filterCatalogCourses(courses, query), sort),
    [courses, query, sort],
  );
  const upcoming = useMemo(() => filterUpcoming(upcomingAll, query), [upcomingAll, query]);

  // La ficha usa la vitrina ya cargada, sin pedirla otra vez al servidor
  const loadedCatalog = useCallback<LoadCatalog>(
    () => Promise.resolve(catalog ? { ok: true, catalog } : { ok: false, reason: 'failed' }),
    [catalog],
  );
  const loadedAccess = useCallback<LoadAccess>(
    () => Promise.resolve({ ok: true, access: access ?? [] }),
    [access],
  );

  // Lo que lee un buscador. Con un curso en la dirección la página es la de ese curso, con su título, su descripción y
  // su dirección canónica. En /cursos es la de la tienda, aunque a la derecha se vea el primer curso de la lista.
  // Mientras el catálogo carga, o si el curso de la dirección no existe, no se toca nada
  const named = subjectSlug !== undefined && catalog ? findSubject(catalog, subjectSlug) : null;
  useDocumentHead(
    named
      ? courseHead(named, window.location.origin)
      : subjectSlug === undefined
        ? catalogHead(window.location.origin)
        : null,
  );

  // El filtro por materia de antes ahora es la ficha del curso. Los enlaces guardados siguen llegando
  if (legacySubject !== null && legacySubject !== '') {
    return <Navigate replace to={coursePath(legacySubject)} />;
  }

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  };

  const total = courses.length + upcomingAll.length;
  const found = shown.length + upcoming.length;
  const selected = subjectSlug ?? shown[0]?.subject.slug ?? courses[0]?.subject.slug ?? null;

  const toolbar = (
    <div
      data-catalog-toolbar
      className="flex min-w-0 flex-wrap items-center gap-x-[1.03rem] gap-y-3 lg:flex-nowrap"
    >
      <div className="relative min-w-0 basis-full lg:flex-1 lg:basis-0">
        <TextField
          type="search"
          label={shared.searchLabel}
          labelHidden
          placeholder={shared.searchPlaceholder}
          value={query}
          autoComplete="off"
          onChange={(event) => {
            update({ q: event.target.value });
          }}
          className="w-full min-w-0 [&_input]:min-h-[2.9375rem] [&_input]:border [&_input]:pr-4 [&_input]:pl-[2.78rem]"
        />
        <Search
          aria-hidden
          strokeWidth={2.4}
          className="pointer-events-none absolute top-1/2 left-[1.075rem] size-[1.045rem] -translate-y-1/2 text-fg-muted"
        />
      </div>
      <p
        role={state.status === 'loading' ? undefined : 'status'}
        className="m-0 min-h-[0.9375rem] text-[0.75rem] leading-[0.9375rem] font-semibold whitespace-nowrap text-fg"
      >
        {catalog === null ? '' : shared.resultCount(found)}
      </p>
      <div className="relative ml-auto w-[11.9375rem] max-w-full min-w-0 flex-none lg:ml-0">
        <SelectField
          label={shared.sortLabel}
          labelHidden
          value={sort}
          onChange={(event) => {
            update({
              orden: event.target.value === 'recommended' ? null : event.target.value,
            });
          }}
          options={COURSE_SORTS.map((value) => ({ value, label: shared.sort[value] }))}
          className="min-w-0 [&_select]:min-h-[2.6875rem] [&_select]:appearance-none [&_select]:border [&_select]:pr-8 [&_select]:pl-[1.03rem] [&_select]:text-[0.75rem]"
        />
        <ChevronDown
          aria-hidden
          strokeWidth={1.9}
          className="pointer-events-none absolute top-1/2 right-1 size-[1.1875rem] -translate-y-1/2 text-fg"
        />
      </div>
    </div>
  );

  return (
    <div data-course-catalog className="flex min-w-0 flex-col">
      {/* Arriba, el título. A la derecha, a la altura del texto, el buscador, el conteo y el orden (17 de diciembre) */}
      <div className="grid min-w-0 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,36rem)] lg:gap-x-8">
        <ScreenHeader
          title={text.title}
          {...(named ? { documentTitle: named.title } : {})}
          className="lg:col-span-2"
        />
        <div className="min-w-0">
          <p className={cn(lead, 'mt-[0.6875rem] max-lg:leading-7')}>{text.lead}</p>
          <p
            className={cn(
              lead,
              'flex flex-wrap items-center gap-x-[0.45rem] max-lg:mt-1 max-lg:leading-7',
            )}
          >
            <span className="inline-flex items-center gap-[0.55rem]">
              <Lock
                aria-hidden
                className="size-[1.125rem] flex-none text-[#fdb94e] [&_rect]:fill-current"
              />
              {text.perkSecure}
            </span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-[0.5rem]">
              <Zap aria-hidden className="size-[1.125rem] flex-none fill-current text-[#fa8a48]" />
              {text.perkInstant}
            </span>
          </p>
        </div>
        {state.status === 'error' ? null : (
          <div className="mt-5 min-w-0 lg:mt-[0.6875rem]">{toolbar}</div>
        )}
      </div>
      {state.status === 'error' ? (
        <div className="mt-6">
          <LoadFailed title={shared.errorTitle} body={shared.errorBody} onRetry={retry} />
        </div>
      ) : (
        <div
          data-catalog-layout
          className="mt-[1.5625rem] grid min-w-0 grid-cols-1 gap-y-5 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-x-[1.5625rem]"
        >
          <nav
            aria-labelledby={`${listId}-titulo`}
            className="min-w-0 lg:min-h-[33rem] lg:border-r lg:border-primary lg:pr-4"
          >
            <h2 id={`${listId}-titulo`} className="sr-only">
              {text.treeTitle}
            </h2>
            {catalog === null ? (
              <div aria-hidden className="flex flex-col gap-3">
                {[0, 1, 2].map((n) => (
                  <Skeleton key={n} className="h-[2.25rem] w-4/5" />
                ))}
              </div>
            ) : found > 0 ? (
              <CourseCatalogTree courses={shown} upcoming={upcoming} selectedSlug={selected} />
            ) : null}
          </nav>
          <section aria-label={text.listTitle} className="min-w-0">
            {state.status === 'loading' ? (
              <div role="status" aria-live="polite" className="flex flex-col gap-5">
                <span className="sr-only">{shared.loading}</span>
                <Skeleton className="h-7 w-1/2" />
                <Skeleton className="h-11 w-full" />
                <Skeleton className="h-64 w-full" />
              </div>
            ) : null}
            {catalog !== null && total === 0 ? (
              <EmptyState title={shared.emptyTitle} description={shared.emptyBody} />
            ) : null}
            {catalog !== null && total > 0 && found === 0 && subjectSlug === undefined ? (
              <EmptyState
                title={shared.noResultsTitle}
                description={text.noResultsBody}
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      update({ q: null });
                    }}
                  >
                    {text.clearSearch}
                  </Button>
                }
              />
            ) : null}
            {catalog !== null && selected !== null && (found > 0 || subjectSlug !== undefined) ? (
              <CourseScreen
                embedded
                subjectSlug={selected}
                loadCatalog={loadedCatalog}
                loadAccess={loadedAccess}
                now={now}
                {...detail}
              />
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
