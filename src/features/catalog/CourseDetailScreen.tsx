// Ficha de curso (/cursos/:materia/:bloque). Un bloque se presenta como curso. Migas, cabecera con sus datos,
// pestañas (Contenido y Temario, y con su bandera Instructor, instructorProfiles, y Reseñas, courseReviews),
// barra lateral fija con la compra en computadora y barra inferior con precio y botón en teléfono. La pestaña activa
// va en ?tab=. La compra es PurchasePanel sin cambios, y sin sesión lleva a crear la cuenta y regresa aquí
import { Check } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled } from '@/config/featureFlags';
import { coveringAccess } from '@/data/catalog/coverage';
import { findBlock } from '@/data/catalog/storeCatalog';
import type { PurchaseOverrides } from './BuyPanel';
import {
  defaultLoadAccess,
  defaultLoadCatalog,
  defaultLoadPublicReviews,
  type LoadAccess,
  type LoadCatalog,
  type LoadPublicReviews,
} from '@/features/store/loaders';
import { InstructorTab } from '@/features/instructors/InstructorTab';
import type { LoadSubjectInstructorView } from '@/features/instructors/loaders';
import { LoadFailed, MyCoursesLink, OwnedBadge, PurchaseIncludes } from '@/features/store/parts';
import {
  blockPath,
  catalogPath,
  coursePath,
  lessonPath,
  myCoursesPath,
  subjectPath,
} from '@/features/store/paths';
import { SubjectReviews, type SubjectReviewsProps } from '@/features/store/SubjectReviews';
import { useLoaded } from '@/features/store/useLoaded';
import { useStoreData } from '@/features/store/useStoreData';
import { t } from '@/i18n/es-MX';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { EmptyState } from '@/ui/states/states';
import { Skeleton } from '@/ui/components/skeleton';
import { Breadcrumbs } from './Breadcrumbs';
import { BuyPanel } from './BuyPanel';
import { CourseCover } from './CourseCover';
import { CoursePrice } from './CourseCard';
import { parseTab, shortText, subjectTone, type CourseTab } from './model';
import { Syllabus } from './Syllabus';
import { useSignedOut } from './useSignedOut';
import { Tabs, type TabItem } from './Tabs';

const text = t.lanes.catalog.detail;
const store = t.lanes.content.store;

export interface CourseDetailScreenProps {
  loadCatalog?: LoadCatalog;
  loadAccess?: LoadAccess;
  now?: () => Date;
  subjectSlug?: string;
  blockSlug?: string;
  /** Las reseñas son de G3. Por omisión las manda la bandera courseReviews, apagada no se pide nada */
  reviewsEnabled?: boolean;
  reviewLoaders?: Omit<SubjectReviewsProps, 'subjectId'>;
  /** La pestaña Instructor. Por omisión la manda la bandera instructorProfiles, apagada no se pide nada */
  instructorEnabled?: boolean;
  loadInstructor?: LoadSubjectInstructorView;
  purchase?: PurchaseOverrides;
  /** Si el carrito está prendido (bandera courseCart). Se inyecta en pruebas */
  cartEnabled?: boolean;
}

/** La calificación del curso, con la de su materia. Solo existe con la bandera de reseñas prendida */
function CourseRating({ subjectId, load }: { subjectId: string; load: LoadPublicReviews }) {
  const loader = useCallback(() => load(subjectId), [load, subjectId]);
  const { state } = useLoaded(loader);
  if (state.status !== 'ready' || !state.value.ok || state.value.reviews === null) return null;
  const { average, count } = state.value.reviews;
  return (
    <Badge variant="neutral" aria-label={text.ratingLabel(average, count)}>
      <span aria-hidden>
        ★ {average.toLocaleString('es-MX', { maximumFractionDigits: 1 })} ({count})
      </span>
    </Badge>
  );
}

function scrollToPurchase() {
  const target = document.getElementById('compra');
  target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  target?.focus({ preventScroll: true });
}

/**
 * Con el carrito prendido (bandera courseCart) el curso es la materia completa y su ficha es la nueva, así que esta
 * dirección lleva allá con esa unidad (?unidad=) y conserva lo que pidió el enlace y la pestaña de Instructor o de Reseñas. Con la
 * bandera apagada la ficha por bloque sigue como estaba
 */
export function CourseDetailScreen({
  cartEnabled = isFeatureEnabled('courseCart'),
  ...props
}: CourseDetailScreenProps) {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const { state } = useLocation() as { state: unknown };
  if (cartEnabled) {
    const target = coursePath(
      props.subjectSlug ?? params.subjectSlug ?? '',
      props.blockSlug ?? params.blockSlug ?? '',
    );
    const tab = searchParams.get('tab');
    const keepTab =
      tab === 'instructor' || tab === 'reviews'
        ? `${target.includes('?') ? '&' : '?'}tab=${tab}`
        : '';
    return <Navigate to={`${target}${keepTab}`} state={state} replace />;
  }
  return <CourseDetailBody {...props} />;
}

function CourseDetailBody({
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  now = () => new Date(),
  subjectSlug,
  blockSlug,
  reviewsEnabled = isFeatureEnabled('courseReviews'),
  reviewLoaders,
  instructorEnabled = isFeatureEnabled('instructorProfiles'),
  loadInstructor,
  purchase,
}: Omit<CourseDetailScreenProps, 'cartEnabled'>) {
  const params = useParams();
  const subjectKey = subjectSlug ?? params.subjectSlug ?? '';
  const blockKey = blockSlug ?? params.blockSlug ?? '';
  const [searchParams, setSearchParams] = useSearchParams();
  const { state, retry } = useStoreData(loadCatalog, loadAccess);
  const signedOut = useSignedOut();

  const found = useMemo(
    () => (state.status === 'ready' ? findBlock(state.value.catalog, subjectKey, blockKey) : null),
    [state, subjectKey, blockKey],
  );

  if (state.status === 'loading') {
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-6">
        <span className="sr-only">{t.lanes.catalog.catalog.loading}</span>
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-8 w-2/3" />
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Skeleton className="h-64 w-full" />
          <div
            aria-hidden
            className="aspect-video w-full animate-pulse rounded-[10px] bg-muted motion-reduce:animate-none"
          />
        </div>
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <>
        <ScreenHeader title={t.lanes.catalog.catalog.title} />
        <LoadFailed
          title={t.lanes.catalog.catalog.errorTitle}
          body={t.lanes.catalog.catalog.errorBody}
          onRetry={retry}
        />
      </>
    );
  }
  if (!found) {
    return (
      <>
        <ScreenHeader title={text.notFoundTitle} />
        <EmptyState
          title={text.notFoundTitle}
          description={text.notFoundBody}
          action={
            <Button asChild variant="secondary">
              <Link to={catalogPath}>{text.backToCatalog}</Link>
            </Button>
          }
        />
      </>
    );
  }

  const { subject, block } = found;
  const { access, catalog } = { access: state.value.access, catalog: state.value.catalog };
  const current = now();
  const owned = coveringAccess(access, { subjectId: subject.id, blockId: block.id }, current);
  const subjectOwned = coveringAccess(access, { subjectId: subject.id }, current);
  const tone = subjectTone(catalog, subject.id);
  const returnTo = blockPath(subject.slug, block.slug, searchParams.get('tab') ?? undefined);
  const firstLesson = block.lessons[0];
  const hasSample = block.lessons.some((lesson) => lesson.isFreeSample);
  const loadReviews = reviewLoaders?.loadReviews ?? defaultLoadPublicReviews;

  const available: CourseTab[] = [
    'content',
    'syllabus',
    ...(instructorEnabled ? (['instructor'] as const) : []),
    ...(reviewsEnabled ? (['reviews'] as const) : []),
  ];
  const active = parseTab(searchParams.get('tab'), available);

  const tabs: TabItem<CourseTab>[] = [
    {
      id: 'content',
      label: text.tabs.content,
      panel: (
        <>
          <section aria-labelledby="sobre-el-curso" className="flex flex-col gap-3">
            <h2 id="sobre-el-curso" className="m-0 text-xl font-extrabold text-heading">
              {text.aboutTitle}
            </h2>
            <p className="m-0 max-w-prose whitespace-pre-line text-base leading-relaxed text-fg">
              {block.description.trim() || text.aboutFallback}
            </p>
            <p className="m-0 text-sm text-fg-muted">
              {text.partOf(subject.title)} {hasSample ? text.sampleNotice : null}
            </p>
          </section>
          {owned || block.offer ? (
            <PurchaseIncludes accessMonths={block.offer?.accessMonths ?? null} />
          ) : null}
        </>
      ),
    },
    {
      id: 'syllabus',
      label: text.tabs.syllabus,
      panel: (
        <section aria-labelledby="temario-curso" className="flex flex-col gap-4">
          <h2 id="temario-curso" className="m-0 text-xl font-extrabold text-heading">
            {text.syllabusTitle}
          </h2>
          <Syllabus
            subject={subject}
            block={block}
            access={access}
            now={current}
            returnTo={returnTo}
            {...(purchase ? { purchase } : {})}
          />
        </section>
      ),
    },
    ...(instructorEnabled
      ? [
          {
            id: 'instructor' as const,
            label: instructorsLaneText.tab.label,
            panel: (
              <InstructorTab
                subjectId={subject.id}
                {...(loadInstructor ? { load: loadInstructor } : {})}
              />
            ),
          },
        ]
      : []),
    ...(reviewsEnabled
      ? [
          {
            id: 'reviews' as const,
            label: text.tabs.reviews,
            panel: (
              <>
                <p className="m-0 text-sm text-fg-muted">{text.reviewsNote(subject.title)}</p>
                <SubjectReviews subjectId={subject.id} showEmpty {...reviewLoaders} />
              </>
            ),
          },
        ]
      : []),
  ];

  const sidebar = text.sidebar;
  return (
    <>
      {/* Banner del curso, como en un LMS. Migas, materia, título, descripción y datos en una franja suave */}
      <div
        data-course-banner
        className="flex min-w-0 flex-col gap-3 rounded-[10px] border border-line bg-cream p-5 lg:p-8"
      >
        <Breadcrumbs
          subjectSlug={subject.slug}
          subjectTitle={subject.title}
          courseTitle={block.title}
        />
        <ScreenHeader
          title={block.title}
          kicker={subject.title}
          {...(block.description ? { description: shortText(block.description) } : {})}
          badges={
            <>
              <Badge variant="neutral">{t.lanes.catalog.card.lessons(block.lessons.length)}</Badge>
              {block.offer ? (
                <Badge variant="neutral">{text.months(block.offer.accessMonths)}</Badge>
              ) : null}
              {reviewsEnabled ? <CourseRating subjectId={subject.id} load={loadReviews} /> : null}
            </>
          }
        />
      </div>
      <div className="grid min-w-0 gap-8 pb-24 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:pb-0">
        <div className="min-w-0 lg:order-1">
          <Tabs
            label={text.tabsLabel}
            idPrefix="curso"
            tabs={tabs}
            active={active}
            onChange={(id) => {
              const next = new URLSearchParams(searchParams);
              if (id === 'content') next.delete('tab');
              else next.set('tab', id);
              setSearchParams(next, { replace: true });
            }}
          />
        </div>
        <aside
          aria-label={sidebar.regionLabel}
          className="flex flex-col gap-4 lg:sticky lg:top-24 lg:order-2"
        >
          <div className="overflow-hidden rounded-[10px] border border-line bg-surface shadow-card">
            <CourseCover subjectTitle={subject.title} tone={tone} />
            <div className="flex flex-col gap-4 p-5">
              {owned ? (
                <>
                  <OwnedBadge endsAt={owned.endsAt} />
                  {firstLesson ? (
                    <Button asChild>
                      <Link to={lessonPath(firstLesson.id)}>{sidebar.goToCourse}</Link>
                    </Button>
                  ) : null}
                  <MyCoursesLink className="inline-flex min-h-11 items-center self-start text-sm" />
                </>
              ) : block.offer ? (
                <div id="compra" tabIndex={-1} className="outline-offset-4">
                  <BuyPanel
                    returnTo={returnTo}
                    productId={block.offer.productId}
                    title={block.title}
                    priceMxn={block.offer.priceMxn}
                    {...purchase}
                  />
                </div>
              ) : (
                // Sin precio no hay nada que comprar. Se dice claro y no se listan las formas de pago
                <div className="flex flex-col gap-1.5" data-not-for-sale>
                  <CoursePrice priceMxn={null} className="text-base text-fg" />
                  <p className="m-0 text-sm text-fg-muted">{sidebar.notForSaleBody}</p>
                </div>
              )}
              {owned || block.offer ? (
                <ul
                  aria-label={store.factsLabel}
                  className="m-0 flex list-none flex-col gap-2 p-0 text-sm text-fg"
                >
                  {store.facts.map((fact) => (
                    <li key={fact} className="flex items-start gap-2.5">
                      <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-ink" />
                      {fact}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
          {subject.offer && !subjectOwned && !owned ? (
            <section
              aria-labelledby="otra-forma"
              className="flex flex-col gap-2 rounded-[10px] border border-line bg-panel/60 p-5"
            >
              <h2 id="otra-forma" className="m-0 text-base font-bold text-fg">
                {sidebar.alsoTitle}
              </h2>
              <Link
                to={subjectPath(subject.slug)}
                className="inline-flex min-h-11 items-center font-semibold text-primary-ink underline underline-offset-4"
              >
                {sidebar.alsoLink(subject.title)}
              </Link>
            </section>
          ) : null}
        </aside>
      </div>
      <MobileBar
        signedOut={signedOut}
        priceMxn={block.offer?.priceMxn ?? null}
        owned={owned !== null}
        goTo={firstLesson ? lessonPath(firstLesson.id) : null}
        returnTo={returnTo}
      />
    </>
  );
}

function MobileBar({
  signedOut,
  priceMxn,
  owned,
  goTo,
  returnTo,
}: {
  signedOut: boolean;
  priceMxn: number | null;
  owned: boolean;
  goTo: string | null;
  returnTo: string;
}) {
  const bar = text.mobileBar;
  if (!owned && priceMxn === null) return null;
  return (
    <div
      role="region"
      aria-label={bar.label}
      className={cn(
        'fixed inset-x-0 z-30 flex items-center justify-between gap-4 border-t border-line bg-surface px-5 py-3 shadow-nav lg:hidden',
        signedOut ? 'bottom-0' : 'bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom))]',
      )}
    >
      {owned ? (
        <>
          <Badge variant="success">{bar.owned}</Badge>
          {/* Sin clases publicadas no hay a dónde entrar, y entonces lleva a Mis cursos */}
          <Button asChild>
            {goTo ? (
              <Link to={goTo}>{bar.goToCourse}</Link>
            ) : (
              <Link to={myCoursesPath}>{store.goToMyCourses}</Link>
            )}
          </Button>
        </>
      ) : (
        <>
          <CoursePrice priceMxn={priceMxn} />
          {signedOut ? (
            <Button asChild>
              <Link to={t.lanes.access.paths.signUp} state={{ from: returnTo }}>
                {bar.signUp}
              </Link>
            </Button>
          ) : (
            <Button type="button" onClick={scrollToPurchase}>
              {bar.buy}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
