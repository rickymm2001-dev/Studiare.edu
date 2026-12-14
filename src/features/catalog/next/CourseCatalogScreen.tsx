// Catálogo de cursos nuevo (/cursos), lámina 18 del rediseño de Ricardo. Se muestra solo con el carrito prendido
// (bandera courseCart), CatalogScreen decide. Un curso es la materia completa. Arriba el título, el texto y Pago
// seguro con Acceso inmediato. Luego buscador, conteo y orden. Abajo, a la izquierda el temario en árbol y a la
// derecha una tarjeta por curso, con el curso próximo al final. El estado vive en la dirección (?q= y ?orden=). El
// filtro ?materia= ya no existe aquí, si llega lleva a la ficha de ese curso. En el teléfono va en una columna, con el
// temario plegado arriba de las tarjetas. Los precios salen de la vitrina, nunca del código
import { ChevronDown, Lock, Search, Zap } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { coveringAccess } from '@/data/catalog/coverage';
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
  CourseCatalogCard,
  CourseCatalogCardSkeleton,
  CourseCatalogUpcomingCard,
} from './CourseCatalogCard';
import {
  filterCatalogCourses,
  filterUpcoming,
  listCatalogCourses,
  sortCatalogCourses,
} from './CourseCatalogModel';
import { defaultLoadQuizScopes, type LoadQuizScopes } from './CourseCatalogQuizzes';
import { CourseCatalogTree } from './CourseCatalogTree';

/** Los textos de buscador, orden y estados son los del catálogo de hoy. Lo nuevo vive en su carril */
const shared = t.lanes.catalog.catalog;
const text = courseCatalogLaneText;

export interface CourseCatalogScreenProps {
  loadCatalog?: LoadCatalog;
  loadAccess?: LoadAccess;
  /** Se pasan en pruebas. Por omisión leen del servidor los cursos próximos y de qué cuelga cada cuestionario */
  loadUpcoming?: LoadUpcoming;
  loadQuizScopes?: LoadQuizScopes;
  now?: () => Date;
}

/** El renglón de 18 px bajo el título, con el interlineado de la lámina */
const lead = 'm-0 text-[1.125rem] leading-[2.025rem] text-fg-muted';

export function CourseCatalogScreen({
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  loadUpcoming = defaultLoadUpcoming,
  loadQuizScopes = defaultLoadQuizScopes,
  now = () => new Date(),
}: CourseCatalogScreenProps) {
  const [params, setParams] = useSearchParams();
  const { state, retry } = useStoreData(loadCatalog, loadAccess);
  const upcomingAll = useUpcomingCourses(loadUpcoming);
  const quizzes = useLoaded(loadQuizScopes).state;
  const treeId = useId();
  const [treeOpen, setTreeOpen] = useState(false);
  const query = params.get('q') ?? '';
  const sort = parseSort(params.get('orden'));
  const legacySubject = params.get('materia');

  const catalog = state.status === 'ready' ? state.value.catalog : null;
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

  const current = now();
  const access = state.status === 'ready' ? state.value.access : [];
  const total = courses.length + upcomingAll.length;
  const found = shown.length + upcoming.length;

  return (
    <div data-course-catalog className="flex min-w-0 flex-col">
      <ScreenHeader title={text.title} />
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
      {state.status === 'error' ? (
        <div className="mt-6">
          <LoadFailed title={shared.errorTitle} body={shared.errorBody} onRetry={retry} />
        </div>
      ) : (
        <>
          <div
            data-catalog-toolbar
            className="mt-[1.675rem] flex min-w-0 flex-wrap items-center gap-x-[1.03rem] gap-y-3"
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
              className="m-0 min-h-[0.9375rem] text-[0.75rem] leading-[0.9375rem] font-semibold whitespace-nowrap text-fg lg:ml-2"
            >
              {catalog === null ? '' : shared.resultCount(found)}
            </p>
            <div className="relative ml-auto w-[11.9375rem] max-w-full min-w-0 lg:ml-0">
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
          <div
            data-catalog-layout
            className="mt-[1.5625rem] grid min-w-0 grid-cols-1 gap-y-5 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-x-[1.5625rem]"
          >
            <nav
              aria-labelledby={`${treeId}-titulo`}
              className="min-w-0 lg:min-h-[33rem] lg:border-r lg:border-primary lg:pr-4"
            >
              <h2 id={`${treeId}-titulo`} className="sr-only">
                {text.treeTitle}
              </h2>
              {catalog === null ? (
                <div aria-hidden className="flex flex-col gap-3">
                  {[0, 1, 2].map((n) => (
                    <Skeleton key={n} className="h-[1.0625rem] w-4/5" />
                  ))}
                </div>
              ) : shown.length + upcoming.length > 0 ? (
                <>
                  <button
                    type="button"
                    aria-expanded={treeOpen}
                    aria-controls={`${treeId}-arbol`}
                    className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-md border border-line-strong bg-surface px-4 text-left text-[0.875rem] font-semibold text-fg lg:hidden"
                    onClick={() => {
                      setTreeOpen((open) => !open);
                    }}
                  >
                    {text.treeToggle}
                    <ChevronDown
                      aria-hidden
                      className={cn('size-4 flex-none', treeOpen && 'rotate-180')}
                    />
                  </button>
                  <div
                    id={`${treeId}-arbol`}
                    data-tree-panel
                    className={cn(!treeOpen && 'max-lg:hidden', 'max-lg:mt-3')}
                  >
                    <CourseCatalogTree courses={shown} upcoming={upcoming} query={query} />
                  </div>
                </>
              ) : null}
            </nav>
            <section aria-labelledby={`${treeId}-cursos`} className="min-w-0">
              <h2 id={`${treeId}-cursos`} className="sr-only">
                {text.listTitle}
              </h2>
              {state.status === 'loading' ? (
                <div role="status" aria-live="polite">
                  <span className="sr-only">{shared.loading}</span>
                  <ul className="m-0 flex list-none flex-col gap-[1.42rem] p-0">
                    {[0, 1, 2].map((n) => (
                      <CourseCatalogCardSkeleton key={n} />
                    ))}
                  </ul>
                </div>
              ) : null}
              {catalog !== null && total === 0 ? (
                <EmptyState title={shared.emptyTitle} description={shared.emptyBody} />
              ) : null}
              {catalog !== null && total > 0 && found === 0 ? (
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
              {catalog !== null && found > 0 ? (
                <ul
                  aria-label={shared.regionLabel}
                  className="m-0 flex list-none flex-col gap-[1.42rem] p-0"
                >
                  {shown.map((course) => (
                    <CourseCatalogCard
                      key={course.subject.id}
                      course={course}
                      owned={
                        coveringAccess(access, { subjectId: course.subject.id }, current) !== null
                      }
                    />
                  ))}
                  {upcoming.map((course) => (
                    <CourseCatalogUpcomingCard key={course.slug} course={course} />
                  ))}
                </ul>
              ) : null}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
