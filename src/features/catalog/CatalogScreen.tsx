// Catálogo público de cursos (/cursos). Se ve sin registrarse, con precios. Cada bloque es un curso y la materia es
// su categoría. Buscador, filtro por materia (columna con conteos en computadora, chips que se desplazan en teléfono,
// también como ?materia=), orden y rejilla de tarjetas de 3, 2 y 1 columnas. El estado vive en la dirección
// (?materia=, ?orden=, ?q=) para poder enlazar. Los precios salen de la vitrina, nunca del código.
// Con el carrito prendido (bandera courseCart) se muestra el catálogo nuevo de la lámina 18, que vive en
// next/CourseCatalogScreen. Apagado, esta pantalla queda como estaba
import { Search } from 'lucide-react';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled } from '@/config/featureFlags';
import { coveringAccess } from '@/data/catalog/coverage';
import {
  defaultLoadAccess,
  defaultLoadCatalog,
  type LoadAccess,
  type LoadCatalog,
} from '@/features/store/loaders';
import { catalogPath } from '@/features/store/paths';
import { LoadFailed } from '@/features/store/parts';
import { useStoreData } from '@/features/store/useStoreData';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { SelectField, TextField } from '@/ui/components/field';
import { Skeleton } from '@/ui/components/skeleton';
import { EmptyState } from '@/ui/states/states';
import { CourseCard, CourseCardSkeleton } from './CourseCard';
import {
  COURSE_SORTS,
  filterCourses,
  listCourses,
  parseSort,
  sortCourses,
  subjectCounts,
} from './model';
import type { PurchaseOverrides } from './BuyPanel';
import { CourseCatalogScreen, type CourseCatalogScreenProps } from './next/CourseCatalogScreen';
import { SubjectOffer } from './SubjectOffer';

const text = t.lanes.catalog.catalog;

export interface CatalogScreenProps {
  loadCatalog?: LoadCatalog;
  loadAccess?: LoadAccess;
  now?: () => Date;
  /** Para probar la compra sin red */
  purchase?: PurchaseOverrides;
  /** Si el carrito está prendido (bandera courseCart), que es cuando se muestra el catálogo nuevo. Se inyecta en pruebas */
  cartEnabled?: boolean;
  /** Lo que solo lee el catálogo nuevo, para probarlo sin red */
  next?: Pick<CourseCatalogScreenProps, 'loadUpcoming' | 'loadQuizScopes' | 'detail'>;
}

const pillClasses = (active: boolean) =>
  cn(
    'inline-flex min-h-11 shrink-0 items-center justify-between gap-3 rounded-full border px-4 text-sm font-semibold whitespace-nowrap transition-colors lg:w-full',
    active
      ? 'border-indicator bg-primary-soft text-heading'
      : 'border-line bg-surface text-fg hover:border-indicator',
  );

export function CatalogScreen({
  cartEnabled = isFeatureEnabled('courseCart'),
  next,
  ...props
}: CatalogScreenProps) {
  if (!cartEnabled) return <CurrentCatalogScreen {...props} />;
  const { loadCatalog, loadAccess, now } = props;
  return (
    <CourseCatalogScreen
      {...(loadCatalog ? { loadCatalog } : {})}
      {...(loadAccess ? { loadAccess } : {})}
      {...(now ? { now } : {})}
      {...next}
    />
  );
}

/** El catálogo de hoy, un curso por bloque. Es el que se ve con el carrito apagado */
function CurrentCatalogScreen({
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  now = () => new Date(),
  purchase,
}: Omit<CatalogScreenProps, 'cartEnabled' | 'next'>) {
  const [params, setParams] = useSearchParams();
  const { state, retry } = useStoreData(loadCatalog, loadAccess);
  const query = params.get('q') ?? '';
  const sort = parseSort(params.get('orden'));
  const subjectParam = params.get('materia');

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  };

  const catalog = state.status === 'ready' ? state.value.catalog : null;
  const courses = useMemo(() => (catalog ? listCourses(catalog) : []), [catalog]);
  const subject = catalog?.subjects.find((candidate) => candidate.slug === subjectParam) ?? null;
  const unknownSubject = catalog !== null && subjectParam !== null && subject === null;
  const shown = useMemo(
    () => sortCourses(filterCourses(courses, { subjectSlug: subject?.slug ?? null, query }), sort),
    [courses, subject, query, sort],
  );
  const counts = useMemo(() => subjectCounts(courses, query), [courses, query]);
  const totalCount = [...counts.values()].reduce((sum, n) => sum + n, 0);
  const current = now();
  const filtered = subject !== null || query.trim() !== '';

  return (
    <>
      <ScreenHeader title={text.title} description={text.description} />
      {state.status === 'error' ? (
        <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />
      ) : (
        <div
          data-catalog-layout
          className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[15rem_minmax(0,1fr)_auto] lg:items-start lg:gap-x-6 lg:gap-y-6"
        >
          {/* Una sola fila de herramientas. En teléfono el orden es buscador, chips y luego conteo con orden */}
          <div className="relative min-w-0 lg:col-span-2 lg:col-start-1 lg:row-start-1">
            <TextField
              type="search"
              label={text.searchLabel}
              labelHidden
              placeholder={text.searchPlaceholder}
              value={query}
              autoComplete="off"
              onChange={(event) => {
                update({ q: event.target.value });
              }}
              className="w-full min-w-0 [&_input]:pl-11"
            />
            <Search
              aria-hidden
              className="pointer-events-none absolute top-3.5 left-4 size-5 text-fg-muted"
            />
          </div>
          <nav
            aria-label={text.subjectsLabel}
            className="min-w-0 lg:sticky lg:top-24 lg:col-start-1 lg:row-start-2"
          >
            {catalog === null ? (
              <div aria-hidden className="flex gap-2 overflow-hidden lg:flex-col">
                {[0, 1, 2, 3].map((n) => (
                  <Skeleton key={n} className="h-11 w-32 rounded-full lg:w-full" />
                ))}
              </div>
            ) : (
              <ul
                data-subject-chips
                className="m-0 flex min-w-0 list-none gap-2 overflow-x-auto p-0 [-ms-overflow-style:none] [scrollbar-width:none] lg:flex-col lg:overflow-visible [&::-webkit-scrollbar]:hidden"
              >
                <li className="lg:w-full">
                  <button
                    type="button"
                    aria-pressed={subject === null}
                    className={pillClasses(subject === null)}
                    onClick={() => {
                      update({ materia: null });
                    }}
                  >
                    <span>{text.allSubjects}</span>
                    <span className="font-normal tabular-nums">{totalCount}</span>
                  </button>
                </li>
                {catalog.subjects.map((candidate) => (
                  <li key={candidate.id} className="lg:w-full">
                    <button
                      type="button"
                      aria-pressed={subject?.id === candidate.id}
                      className={pillClasses(subject?.id === candidate.id)}
                      onClick={() => {
                        update({ materia: candidate.slug });
                      }}
                    >
                      <span>{candidate.title}</span>
                      <span className="font-normal tabular-nums">
                        {counts.get(candidate.id) ?? 0}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </nav>
          <div className="flex min-w-0 items-center justify-between gap-3 lg:col-start-3 lg:row-start-1 lg:justify-end lg:gap-4">
            <p
              role={state.status === 'loading' ? undefined : 'status'}
              className="m-0 min-h-6 text-sm font-semibold whitespace-nowrap text-fg"
            >
              {catalog === null ? '' : text.resultCount(shown.length)}
            </p>
            <SelectField
              label={text.sortLabel}
              labelHidden
              value={sort}
              onChange={(event) => {
                update({
                  orden: event.target.value === 'recommended' ? null : event.target.value,
                });
              }}
              options={COURSE_SORTS.map((value) => ({ value, label: text.sort[value] }))}
              className="w-48 min-w-0 shrink [&_select]:min-h-11 [&_select]:text-sm"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-2 lg:col-start-2 lg:row-start-2">
            {unknownSubject ? (
              <p role="status" className="m-0 text-sm font-semibold text-fg">
                {text.unknownSubjectTitle}. {text.unknownSubjectBody}
              </p>
            ) : null}
            {catalog !== null && subject !== null ? (
              <SubjectOffer
                subject={subject}
                access={state.status === 'ready' ? state.value.access : []}
                now={current}
                returnTo={`${catalogPath}?materia=${encodeURIComponent(subject.slug)}`}
                {...(purchase ? { purchase } : {})}
              />
            ) : null}
            {state.status === 'loading' ? (
              <div role="status" aria-live="polite">
                <span className="sr-only">{text.loading}</span>
                <ul className="m-0 grid list-none gap-5 p-0 sm:grid-cols-2 xl:grid-cols-3">
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <CourseCardSkeleton key={n} />
                  ))}
                </ul>
              </div>
            ) : null}
            {catalog !== null && courses.length === 0 ? (
              <EmptyState title={text.emptyTitle} description={text.emptyBody} />
            ) : null}
            {catalog !== null && courses.length > 0 && shown.length === 0 ? (
              <EmptyState
                title={text.noResultsTitle}
                description={text.noResultsBody}
                action={
                  filtered ? (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        update({ q: null, materia: null });
                      }}
                    >
                      {text.clearFilters}
                    </Button>
                  ) : null
                }
              />
            ) : null}
            {catalog !== null && shown.length > 0 ? (
              <ul
                aria-label={text.regionLabel}
                className="m-0 grid list-none gap-5 p-0 sm:grid-cols-2 xl:grid-cols-3"
              >
                {shown.map((course) => (
                  <CourseCard
                    key={course.block.id}
                    course={course}
                    owned={
                      state.status === 'ready' &&
                      coveringAccess(
                        state.value.access,
                        { subjectId: course.subject.id, blockId: course.block.id },
                        current,
                      ) !== null
                    }
                  />
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}
