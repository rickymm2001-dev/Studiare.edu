// Ficha nueva de un curso (/cursos/:materia), rediseño de Ricardo del 14 de diciembre de 2026, láminas 20 y 23. Un curso
// es la materia completa. Migas, título con su descripción y sus dos precios, las pestañas Temario e Instructor (y
// Reseñas, cada una con su bandera) y a la derecha la caja Tu carrito. Ya no hay compra directa con forma de pago,
// todo pasa por el carrito y se paga en /carrito. Se ve sin sesión y con sesión. En el teléfono va en una columna, con
// la caja debajo del temario y una barra fija con el total. Solo existe con la bandera courseCart (CourseScreenRoute).
// Las medidas en px son las de la lámina a 1280 px de ancho, y los precios salen todos del catálogo
import { Sparkles } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { AlumniReviewsApi } from '@/data/alumniReviews/alumniReviews';
import { findSubject } from '@/data/catalog/storeCatalog';
import { courseDurations, courseSaving } from '@/engines/courseFacts';
import { AlumniReviews } from '@/features/alumniReviews/AlumniReviews';
import { useDocumentHead } from '@/features/blog/useDocumentHead';
import { useCartIds } from '@/features/cart/useCart';
import { InstructorTab } from '@/features/instructors/InstructorTab';
import type { LoadSubjectInstructorView } from '@/features/instructors/loaders';
import { subjectPrices } from '@/features/landing/landingData';
import {
  defaultLoadAccess,
  defaultLoadCatalog,
  type LoadAccess,
  type LoadCatalog,
} from '@/features/store/loaders';
import { LoadFailed } from '@/features/store/parts';
import { catalogPath } from '@/features/store/paths';
import { SubjectReviews, type SubjectReviewsProps } from '@/features/store/SubjectReviews';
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
import { EmptyState } from '@/ui/states/states';
import { Tabs, type TabItem } from '../Tabs';
import { useSignedOut } from '../useSignedOut';
import { BuyCourseButton } from './BuyCourseButton';
import { CourseCartBar, CourseCartBox } from './CourseCartBox';
import {
  courseState,
  indexProducts,
  parseCourseTab,
  type CatalogProduct,
  type CourseScreenTab,
  type ProductIndex,
} from './CourseScreenModel';
import { courseHead } from './courseSeo';
import { CourseUnits } from './CourseUnits';

const text = courseDetailLaneText;
const NO_ACCESS: readonly AccessEntry[] = [];
const catalogText = t.lanes.catalog;

/** Dos columnas con las proporciones de la lámina, 744.6 px y 449.2 px separadas por 21.5 px */
const columns =
  'grid min-w-0 gap-y-8 lg:grid-cols-[minmax(0,744.6fr)_minmax(0,449.2fr)] lg:items-start lg:gap-x-[21.5px]';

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
   * con el título del curso como h2 bajo el h1 Cursos y con lo incluido por tiempo limitado bajo los precios
   */
  embedded?: boolean;
}

interface PriceTag {
  key: string;
  priceMxn: number;
  label: string;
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
  loadInstructor,
  supportEnabled = isFeatureEnabled('courseSupport'),
  supportApi,
  embedded = false,
}: CourseScreenProps) {
  const params = useParams();
  const subjectKey = subjectSlug ?? params.subjectSlug ?? '';
  const [searchParams, setSearchParams] = useSearchParams();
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

  if (state.status === 'loading') {
    return (
      <div role="status" aria-live="polite" className={columns}>
        <span className="sr-only">{text.loading}</span>
        <div className="flex min-w-0 flex-col gap-6">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
        <Skeleton className="h-96 w-full rounded-b-[45px]" />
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
  // Como en la lámina, por clase y por curso. Si las clases no se venden sueltas va el precio por unidad
  const priceTags: PriceTag[] = [
    ...(prices.lesson
      ? [
          {
            key: 'lesson',
            priceMxn: prices.lesson.priceMxn,
            label: prices.lesson.from ? text.prices.perLessonFrom : text.prices.perLesson,
          },
        ]
      : prices.block
        ? [
            {
              key: 'unit',
              priceMxn: prices.block.priceMxn,
              label: prices.block.from ? text.prices.perUnitFrom : text.prices.perUnit,
            },
          ]
        : []),
    ...(prices.full
      ? [{ key: 'course', priceMxn: prices.full.priceMxn, label: text.prices.perCourse }]
      : []),
  ];

  const available: CourseScreenTab[] = [
    'syllabus',
    ...(instructorEnabled ? (['instructor'] as const) : []),
    ...(reviewsEnabled || alumniEnabled ? (['reviews'] as const) : []),
  ];
  const active = parseCourseTab(searchParams.get('tab'), available);
  const tabs: TabItem<CourseScreenTab>[] = [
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
          courseAction={desktop}
        />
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
    ...(reviewsEnabled || alumniEnabled
      ? [
          {
            id: 'reviews' as const,
            label: text.tabs.reviews,
            panel: (
              <div className="flex flex-col gap-8">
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
  // Lo que trae el curso. Las clases sin duración, o con una que no es creíble, no entran a la suma y el total lo dice
  const video = durations?.course ?? null;
  const facts = [
    courseCatalogLaneText.card.units(subject.blocks.length),
    courseCatalogLaneText.card.lessons(prices.lessons),
    ...(video && video.counted > 0
      ? [
          (video.missing > 0 ? text.facts.videoAtLeast : text.facts.video)(
            contentLaneText.store.duration(video.seconds),
          ),
        ]
      : []),
  ];
  // El ahorro del curso completo sale de los precios del catálogo. A quien ya lo tiene no se le dice
  const owned =
    courseState(subject, { access: state.value.access, now: now(), cart: cartIds }).kind ===
    'owned';
  const saving = owned ? null : courseSaving(subject);
  const Title = embedded ? 'h2' : 'h1';
  return (
    // La barra de arriba mide 65 px y el contenido empieza 32 px abajo. La lámina pone las migas y la banda a 26.4 px
    <div
      data-course-screen=""
      className={cn(columns, !embedded && 'lg:-mt-[5.6px]', cartIds.length > 0 && 'max-lg:pb-20')}
    >
      {/* Dentro de la tienda el título de la pestaña lo pone la tienda, para que /cursos no tome el del primer curso */}
      {embedded ? null : <title>{t.app.documentTitle(subject.title)}</title>}
      <div className="flex min-w-0 flex-col">
        {/* Arriba, Volver a la tienda en lugar de las migas (lámina 3 del 16 de diciembre de 2026). Dentro de la
            tienda no hace falta */}
        {embedded ? null : (
          <p className="m-0">
            <Link
              to={catalogPath}
              className="inline-flex min-h-11 items-center rounded-sm text-[1.0625rem] leading-5 font-medium text-heading underline decoration-1 underline-offset-2 hover:decoration-2 lg:min-h-0"
            >
              {text.backToStore}
            </Link>
          </p>
        )}

        <div
          className={cn(
            'flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between lg:gap-8',
            embedded ? 'mt-0' : 'mt-2 lg:mt-[25.3px]',
          )}
        >
          <div className="flex min-w-0 flex-col gap-[6.7px]">
            <Title
              tabIndex={-1}
              className="m-0 text-[1.375rem] leading-[1.625rem] font-extrabold tracking-[-0.44px] break-words text-heading outline-none"
            >
              {subject.title}
            </Title>
            {description ? (
              <p className="m-0 max-w-prose text-base whitespace-pre-line text-fg">{description}</p>
            ) : null}
            <p data-course-facts="" className="m-0 text-[0.875rem] leading-5 text-fg-muted">
              {facts.join(' · ')}
            </p>
          </div>
          {priceTags.length > 0 ? (
            <ul
              aria-label={text.prices.label}
              className="m-0 flex shrink-0 list-none gap-8 p-0 lg:gap-[45.1px] lg:pt-[3.2px] lg:text-right"
            >
              {priceTags.map((tag) => (
                <li key={tag.key} data-price={tag.key} className="flex flex-col lg:min-w-[103.4px]">
                  <span className="text-[1.25rem] leading-6 font-extrabold tracking-[-0.49px] whitespace-nowrap text-heading">
                    {t.billing.price(tag.priceMxn)}
                  </span>
                  <span className="text-lg leading-[1.0625rem] tracking-[-0.49px] text-heading">
                    {tag.label}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {saving ? (
          <p
            data-course-saving={saving.basis}
            className="m-0 mt-3 text-[0.9375rem] leading-snug font-semibold text-heading"
          >
            {text.saving[saving.basis](t.billing.price(saving.savedMxn), saving.percent)}
          </p>
        ) : null}

        {/* En la tienda, lo incluido por tiempo limitado va bajo los precios, a la vista (Ricardo, 17 de diciembre) */}
        {embedded ? (
          <p
            data-course-included=""
            className="m-0 mt-4 flex items-start gap-2 border-l-[3px] border-primary py-1 pl-3 text-[0.875rem] leading-snug font-semibold text-heading lg:text-[0.9375rem]"
          >
            <Sparkles aria-hidden className="mt-[0.15rem] size-4 flex-none text-primary-ink" />
            {courseCatalogLaneText.card.included}
          </p>
        ) : null}

        {/* En el teléfono, comprar el curso completo queda bajo los precios y no hasta el temario */}
        {desktop ? null : (
          <BuyCourseButton
            subject={subject}
            access={state.value.access}
            now={now()}
            index={index}
            className="mt-4"
          />
        )}

        {supportEnabled ? (
          <SupportPerks
            key={subject.id}
            subject={subject}
            access={state.value.access}
            now={now()}
            index={index}
            className="mt-6 lg:mt-5"
            {...(supportApi ? { api: supportApi } : {})}
          />
        ) : null}

        <div className="mt-6 lg:mt-5">
          <Tabs
            label={text.tabsLabel}
            idPrefix="curso"
            tabs={tabs}
            active={active}
            onChange={(id) => {
              const next = new URLSearchParams(searchParams);
              if (id === 'syllabus') next.delete('tab');
              else next.set('tab', id);
              setSearchParams(next, { replace: true });
            }}
            classNames={{
              root: 'gap-[24.5px]',
              list: '[&>button]:min-w-[97.9px] [&>button]:justify-center',
            }}
          />
        </div>
      </div>

      <CourseCartBox
        index={index}
        notes={supportNotes}
        className="lg:[@media(min-height:700px)]:sticky lg:[@media(min-height:700px)]:top-[calc(var(--spacing-topbar)+1.65rem)]"
      />
      <CourseCartBar index={index} aboveNav={!signedOut} />
    </div>
  );
}
