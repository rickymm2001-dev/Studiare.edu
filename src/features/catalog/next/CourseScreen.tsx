// La ficha de un curso, que vive dentro de la tienda (/cursos y /cursos/:materia). Un curso es la materia completa. Al
// centro, una tarjeta con la cabecera en el tono de la materia (título, descripción y lo que trae), el renglón de compra y
// las pestañas Temario, Instructor y Reseñas, cada una con su bandera. A la derecha la caja Tu carrito y, en computadora,
// quién da el curso. Todo se paga en /carrito. Se ve sin sesión y con sesión. En el teléfono va en una columna, con una
// barra fija con el total. Solo existe con la bandera courseCart (CourseScreenRoute). Los precios salen del catálogo
import { BookOpen, CirclePlay, ClipboardCheck, Clock } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { AlumniReviewsApi } from '@/data/alumniReviews/alumniReviews';
import { findSubject } from '@/data/catalog/storeCatalog';
import { courseDurations } from '@/engines/courseFacts';
import { AlumniReviews } from '@/features/alumniReviews/AlumniReviews';
import { useDocumentHead } from '@/features/blog/useDocumentHead';
import { useCartIds } from '@/features/cart/useCart';
import { InstructorCard, InstructorDetails } from '@/features/instructors/InstructorTab';
import {
  defaultLoadSubjectInstructor,
  type LoadSubjectInstructorView,
  type SubjectCardResult,
} from '@/features/instructors/loaders';
import { subjectPrices } from '@/features/landing/landingData';
import {
  defaultLoadAccess,
  defaultLoadCatalog,
  type LoadAccess,
  type LoadCatalog,
} from '@/features/store/loaders';
import { LoadFailed } from '@/features/store/parts';
import { asksOpenUnit, catalogPath } from '@/features/store/paths';
import { SubjectReviews, type SubjectReviewsProps } from '@/features/store/SubjectReviews';
import { useLoaded } from '@/features/store/useLoaded';
import { useStoreData } from '@/features/store/useStoreData';
import type { CourseSupportApi } from '@/data/catalog/courseSupport';
import { SupportPerks } from '@/features/support/SupportPerks';
import { useCartSupport } from '@/features/support/useCartSupport';
import type { AccessEntry } from '@/data/catalog/myCourses';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { cn } from '@/ui/cn';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import { Button } from '@/ui/components/button';
import { Skeleton } from '@/ui/components/skeleton';
import { Tabs, type TabOption } from '@/ui/components/tabs';
import { EmptyState } from '@/ui/states/states';
import { useSignedOut } from '../useSignedOut';
import { BuyCourseButton } from './BuyCourseButton';
import { CourseCartBar, CourseCartBox } from './CourseCartBox';
import { courseColumns, coursePanel } from './courseLayout';
import {
  indexProducts,
  parseCourseTab,
  sharedAccessMonths,
  type CatalogProduct,
  type CourseScreenTab,
  type ProductIndex,
} from './CourseScreenModel';
import { courseHead } from './courseSeo';
import { CourseUnits } from './CourseUnits';
import { SubjectBand } from './SubjectBand';

const text = courseDetailLaneText;
const NO_ACCESS: readonly AccessEntry[] = [];
const catalogText = t.lanes.catalog;
const NO_INSTRUCTOR: SubjectCardResult = { ok: true, instructor: null };
/**
 * 44 px de alto en el teléfono y en la tableta. En la pantalla más angosta las pestañas se juntan para que las tres quepan
 * sin recorrerse
 */
const tabFit = 'max-xl:[&>[role=tab]]:min-h-touch max-[359px]:[&>[role=tab]]:px-2';

export interface CourseScreenProps {
  loadCatalog?: LoadCatalog;
  loadAccess?: LoadAccess;
  now?: () => Date;
  subjectSlug?: string;
  /** La pestaña Reseñas. Por omisión la manda la bandera courseReviews, apagada no se pide nada */
  reviewsEnabled?: boolean;
  reviewLoaders?: Omit<SubjectReviewsProps, 'subjectId'>;
  /** Las reseñas de exalumnos, en la misma pestaña. Por omisión las manda la bandera alumniReviews */
  alumniEnabled?: boolean;
  loadAlumni?: AlumniReviewsApi['forSubject'];
  /** La pestaña Instructor. Por omisión la manda la bandera instructorProfiles, apagada no se pide nada */
  instructorEnabled?: boolean;
  loadInstructor?: LoadSubjectInstructorView;
  /** El seguimiento por WhatsApp y Meet. Por omisión lo manda la bandera courseSupport, apagada no se pide nada */
  supportEnabled?: boolean;
  supportApi?: Pick<CourseSupportApi, 'loadPublic'>;
  /**
   * Dentro de la tienda (/cursos), a la derecha de la lista de cursos (17 de diciembre de 2026). Sin Volver a la tienda,
   * y con el título del curso como h2 bajo el h1 Tienda
   */
  embedded?: boolean;
  /** Cuántas evaluaciones trae el curso. null o sin él si no se sabe, y entonces no se dice */
  quizzes?: number | null;
}

export function CourseScreen({
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  now = () => new Date(),
  subjectSlug,
  reviewsEnabled = isFeatureEnabled('courseReviews'),
  reviewLoaders,
  alumniEnabled = isFeatureEnabled('alumniReviews'),
  loadAlumni,
  instructorEnabled = isFeatureEnabled('instructorProfiles'),
  loadInstructor = defaultLoadSubjectInstructor,
  supportEnabled = isFeatureEnabled('courseSupport'),
  supportApi,
  embedded = false,
  quizzes = null,
}: CourseScreenProps) {
  const params = useParams();
  const subjectKey = subjectSlug ?? params.subjectSlug ?? '';
  const [searchParams, setSearchParams] = useSearchParams();
  const { state: routeState } = useLocation() as { state: unknown };
  const { state, retry } = useStoreData(loadCatalog, loadAccess);
  const signedOut = useSignedOut();
  const desktop = useMediaQuery(DESKTOP_QUERY);

  const catalog = state.status === 'ready' ? state.value.catalog : null;
  const index = useMemo<ProductIndex>(
    () => (catalog ? indexProducts(catalog) : new Map<string, CatalogProduct>()),
    [catalog],
  );
  const subject = catalog ? findSubject(catalog, subjectKey) : null;
  const cartIds = useCartIds();
  // Fuera de la tienda la ficha es la página del curso, así que lleva su descripción y su dirección canónica. Dentro
  // de la tienda las pone la tienda, que sabe si la dirección nombra a este curso (CourseCatalogScreen)
  useDocumentHead(!embedded && subject ? courseHead(subject, window.location.origin) : null);
  const durations = useMemo(() => (subject ? courseDurations(subject) : null), [subject]);
  const supportNotes = useCartSupport({
    ids: cartIds,
    index,
    access: state.status === 'ready' ? state.value.access : NO_ACCESS,
    now: now(),
    enabled: supportEnabled,
    ...(supportApi ? { api: supportApi } : {}),
  });

  const available: CourseScreenTab[] = [
    'syllabus',
    ...(instructorEnabled ? (['instructor'] as const) : []),
    ...(reviewsEnabled || alumniEnabled ? (['reviews'] as const) : []),
  ];
  const active = parseCourseTab(searchParams.get('tab'), available);
  // Quién da el curso se lee una vez para su pestaña y para la tarjeta bajo el carrito. En el teléfono no hay tarjeta, así
  // que solo se pide al abrir la pestaña
  const instructorOf =
    instructorEnabled && (desktop || active === 'instructor') ? (subject?.id ?? null) : null;
  const readInstructor = useCallback(
    () => (instructorOf === null ? Promise.resolve(NO_INSTRUCTOR) : loadInstructor(instructorOf)),
    [instructorOf, loadInstructor],
  );
  const instructor = useLoaded(readInstructor).state;

  if (state.status === 'loading') {
    return (
      // Del alto de la ventana, para que el pie no salte cuando llega el curso
      <div role="status" aria-live="polite" className={cn(courseColumns, 'min-h-dvh')}>
        <span className="sr-only">{text.loading}</span>
        <div className="flex min-w-0 flex-col gap-4">
          <Skeleton className="h-36 w-full rounded-lg" />
          <Skeleton className="h-64 w-full rounded-lg" />
        </div>
        <Skeleton className="h-80 w-full rounded-lg" />
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <>
        {embedded ? null : <ScreenHeader title={catalogText.catalog.title} />}
        <LoadFailed
          title={catalogText.catalog.errorTitle}
          body={catalogText.catalog.errorBody}
          onRetry={retry}
        />
      </>
    );
  }
  if (!subject) {
    return (
      <>
        {embedded ? null : <ScreenHeader title={catalogText.detail.notFoundTitle} />}
        <EmptyState
          title={catalogText.detail.notFoundTitle}
          description={catalogText.detail.notFoundBody}
          action={
            <Button asChild variant="secondary">
              <Link to={catalogPath}>{catalogText.detail.backToCatalog}</Link>
            </Button>
          }
        />
      </>
    );
  }

  const prices = subjectPrices(subject);
  // Lo que trae el curso. Las clases sin duración, o con una que no es creíble, no entran a la suma y el total lo dice
  const video = durations?.course ?? null;
  const facts = [
    { icon: BookOpen, label: courseCatalogLaneText.card.units(subject.blocks.length) },
    { icon: CirclePlay, label: courseCatalogLaneText.card.lessons(prices.lessons) },
    ...(quizzes !== null && quizzes > 0
      ? [{ icon: ClipboardCheck, label: courseCatalogLaneText.card.quizzes(quizzes) }]
      : []),
    ...(video && video.counted > 0
      ? [
          {
            icon: Clock,
            label: (video.missing > 0 ? text.facts.videoAtLeast : text.facts.video)(
              contentLaneText.store.duration(video.seconds),
            ),
          },
        ]
      : []),
  ];

  const tabs: TabOption<CourseScreenTab>[] = [
    {
      id: 'syllabus',
      label: text.tabs.syllabus,
      panel: (
        <CourseUnits
          // Al cambiar de curso en la tienda se vuelve a empezar, con todas las unidades cerradas
          key={subject.id}
          subject={subject}
          access={state.value.access}
          now={now()}
          index={index}
          unitSlug={searchParams.get('unidad')}
          openUnit={asksOpenUnit(routeState)}
        />
      ),
    },
    ...(instructorEnabled
      ? [
          {
            id: 'instructor' as const,
            label: instructorsLaneText.tab.label,
            panel: <InstructorDetails state={instructor} />,
          },
        ]
      : []),
    ...(reviewsEnabled || alumniEnabled
      ? [
          {
            id: 'reviews' as const,
            label: text.tabs.reviews,
            panel: (
              <div className="flex flex-col gap-6">
                {reviewsEnabled ? (
                  <SubjectReviews subjectId={subject.id} showEmpty {...reviewLoaders} />
                ) : null}
                {alumniEnabled ? (
                  <AlumniReviews
                    key={subject.id}
                    subjectId={subject.id}
                    showEmpty={!reviewsEnabled}
                    {...(loadAlumni ? { load: loadAlumni } : {})}
                  />
                ) : null}
              </div>
            ),
          },
        ]
      : []),
  ];

  const description = subject.description.trim();
  const Title = embedded ? 'h2' : 'h1';
  return (
    <div
      data-course-screen=""
      className={cn(courseColumns, !embedded && cartIds.length > 0 && 'max-lg:pb-20')}
    >
      {/* Dentro de la tienda el título de la pestaña lo pone la tienda, para que /cursos no tome el del primer curso. También
          el hueco de la barra fija, que va después de su franja del pie */}
      {embedded ? null : <title>{t.app.documentTitle(subject.title)}</title>}
      <div className="flex min-w-0 flex-col gap-5">
        {/* Dentro de la tienda no hace falta Volver a la tienda */}
        {embedded ? null : (
          <Link
            to={catalogPath}
            className="inline-flex min-h-touch items-center self-start rounded-sm font-semibold text-primary-ink underline underline-offset-4 hover:decoration-2"
          >
            {text.backToStore}
          </Link>
        )}

        <article className={coursePanel}>
          <SubjectBand slug={subject.slug}>
            <Title
              tabIndex={-1}
              className="m-0 text-2xl leading-tight font-extrabold tracking-tight break-words text-heading outline-none"
            >
              {subject.title}
            </Title>
            {description ? (
              <p className="m-0 max-w-prose text-base leading-relaxed whitespace-pre-line text-fg">
                {description}
              </p>
            ) : null}
            <ul
              data-course-facts=""
              className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-sm font-semibold text-heading"
            >
              {facts.map(({ icon: Icon, label }) => (
                <li key={label} className="inline-flex items-center gap-1.5">
                  <Icon aria-hidden strokeWidth={1.75} className="size-4 shrink-0" />
                  {label}
                </li>
              ))}
            </ul>
          </SubjectBand>

          <BuyCourseButton
            // Al cambiar de curso no se arrastra el aviso del anterior
            key={subject.id}
            subject={subject}
            access={state.value.access}
            now={now()}
            index={index}
          />

          <div className="px-5 pt-4 pb-5">
            <Tabs
              label={text.tabsLabel}
              tabs={tabs}
              value={active}
              onChange={(id) => {
                const next = new URLSearchParams(searchParams);
                if (id === 'syllabus') next.delete('tab');
                else next.set('tab', id);
                setSearchParams(next, { replace: true });
              }}
              listClassName={tabFit}
            />
          </div>
        </article>

        {supportEnabled ? (
          <SupportPerks
            key={subject.id}
            subject={subject}
            access={state.value.access}
            now={now()}
            index={index}
            className="border-t-0 pt-1"
            {...(supportApi ? { api: supportApi } : {})}
          />
        ) : null}
      </div>

      <div className="flex min-w-0 flex-col gap-4 lg:[@media(min-height:860px)]:sticky lg:[@media(min-height:860px)]:top-[calc(var(--spacing-topbar)+1.25rem)]">
        <CourseCartBox
          index={index}
          notes={supportNotes}
          quizzes={quizzes !== null && quizzes > 0}
          courseMonths={
            subject.offer?.accessMonths ??
            sharedAccessMonths([...index.values()].filter((item) => item.subject.id === subject.id))
          }
        />
        {/* Quién da el curso, siempre a la vista en computadora. En su pestaña ya sale completo */}
        {instructorEnabled && desktop && active !== 'instructor' ? (
          <InstructorCard state={instructor} />
        ) : null}
      </div>
      <CourseCartBar index={index} aboveNav={!signedOut} />
    </div>
  );
}
