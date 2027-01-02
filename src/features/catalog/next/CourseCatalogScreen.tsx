// La tienda de cursos (/cursos y /cursos/:materia). Desde el 17 de diciembre de 2026 la tienda y la ficha del curso son
// una sola pantalla, con el borrador que aprobó Ricardo. Arriba el título y su explicación. Abajo, a la izquierda la lista
// de cursos, al centro la ficha del curso elegido con su temario y a la derecha la caja Tu carrito. Un curso próximo abre su
// cuestionario de registro ahí mismo, con ?proximo=. Al pie va la franja de pago seguro. Ricardo quitó el buscador, el
// conteo y el orden en la lámina 4 del 28 de diciembre de 2026. En /cursos se ve el primer curso de la lista. Cada curso
// conserva su dirección, para que los enlaces compartidos sigan llegando. El filtro ?materia= de antes lleva a la ficha de ese curso. En el teléfono va en una columna, con la lista en una fila que se
// desliza. Los precios salen de la vitrina, nunca del código
import { useCallback, useId, useMemo } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import type { AccessEntry } from '@/data/catalog/myCourses';
import { findSubject } from '@/data/catalog/storeCatalog';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { useDocumentHead } from '@/features/blog/useDocumentHead';
import { useCartIds } from '@/features/cart/useCart';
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
import { t } from '@/i18n/es-MX';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { cn } from '@/ui/cn';
import { Skeleton } from '@/ui/components/skeleton';
import { EmptyState } from '@/ui/states/states';
import { isFeatureEnabled } from '@/config/featureFlags';
import { courseHoldings, listCatalogCourses, UPCOMING_PARAM } from './CourseCatalogModel';
import { defaultLoadQuizScopes, type LoadQuizScopes } from './CourseCatalogQuizzes';
import { CourseCatalogTree } from './CourseCatalogTree';
import { CourseScreen, type CourseScreenProps } from './CourseScreen';
import { catalogHead, courseHead } from './courseSeo';
import { PurchaseTrustStrip, type PurchaseTrustStripProps } from './PurchaseTrustStrip';
import { UpcomingCoursePanel, type UpcomingCoursePanelProps } from './UpcomingCoursePanel';

/** Los textos de los estados son los del catálogo de hoy. Lo nuevo vive en su carril */
const shared = t.lanes.catalog.catalog;
const text = courseCatalogLaneText;
const NO_ACCESS: readonly AccessEntry[] = [];
const NO_UPCOMING: readonly UpcomingCourse[] = [];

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
  /** Lo que recibe el registro de un curso próximo. Se pasa en pruebas */
  waitlist?: Pick<UpcomingCoursePanelProps, 'join' | 'readCode' | 'supportEmail'>;
  /** Los medios de pago y la invitación del pie. Se pasa en pruebas */
  trust?: PurchaseTrustStripProps;
}

export function CourseCatalogScreen({
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  loadUpcoming = defaultLoadUpcoming,
  loadQuizScopes = defaultLoadQuizScopes,
  now = () => new Date(),
  subjectSlug,
  detail,
  waitlist,
  trust,
}: CourseCatalogScreenProps) {
  const [params] = useSearchParams();
  const { state, retry } = useStoreData(loadCatalog, loadAccess);
  // Sin servidor o con un fallo no hay cursos próximos y nadie ve un error
  const soon = useLoaded(loadUpcoming).state;
  const upcoming = soon.status === 'ready' ? soon.value : NO_UPCOMING;
  const quizzes = useLoaded(loadQuizScopes).state;
  const cartIds = useCartIds();
  const listId = useId();
  const legacySubject = params.get('materia');

  const catalog = state.status === 'ready' ? state.value.catalog : null;
  const access = state.status === 'ready' ? state.value.access : null;
  const quizScopes = quizzes.status === 'ready' ? quizzes.value : null;
  const courses = useMemo(
    () => (catalog ? listCatalogCourses(catalog, quizScopes) : []),
    [catalog, quizScopes],
  );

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

  const total = courses.length + upcoming.length;
  // Un curso próximo se ve si lo pide la dirección o si todavía no hay ningún curso publicado
  const askedUpcoming = subjectSlug === undefined ? params.get(UPCOMING_PARAM) : null;
  const shownUpcoming =
    (askedUpcoming ? upcoming.find((course) => course.slug === askedUpcoming) : undefined) ??
    (subjectSlug === undefined && courses.length === 0 ? upcoming[0] : undefined) ??
    null;
  const selected = shownUpcoming
    ? null
    : (subjectSlug ?? (courses.length > 0 ? courses[0]?.subject.slug : null) ?? null);
  // Mientras llegan los próximos no se pinta otro curso en lugar del que se pidió, ni se dice que la tienda está vacía
  const waitingUpcoming =
    catalog !== null &&
    soon.status === 'loading' &&
    ((askedUpcoming !== null && askedUpcoming !== '') || courses.length === 0) &&
    subjectSlug === undefined;
  const holdings = courseHoldings(courses, access ?? [], now());
  const documentTitle = named?.title ?? (askedUpcoming ? shownUpcoming?.title : undefined);

  return (
    <div
      data-course-catalog
      // El hueco que libra la barra fija del carrito va aquí, después de la franja del pie, para que no la tape. Con poca
      // altura esa barra no sale
      className={cn(
        'flex min-w-0 flex-col',
        catalog !== null && cartIds.length > 0 && 'max-lg:pb-20 [@media(max-height:500px)]:pb-0',
      )}
    >
      <ScreenHeader
        title={text.title}
        description={text.lead}
        {...(documentTitle ? { documentTitle } : {})}
      />
      {state.status === 'error' ? (
        <div className="mt-6">
          <LoadFailed title={shared.errorTitle} body={shared.errorBody} onRetry={retry} />
        </div>
      ) : (
        <div
          data-catalog-layout
          // A 1280 px con el menú abierto la lista va angosta, para que cada clase quepa con su precio en un renglón.
          // El corte ancho va en rem, porque Tailwind no ordena px contra rem y xl lo pisaría
          className="mt-5 grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[12.5rem_minmax(0,1fr)] min-[83.75rem]:grid-cols-[14.25rem_minmax(0,1fr)]"
        >
          <nav aria-labelledby={`${listId}-titulo`} className="min-w-0">
            <h2 id={`${listId}-titulo`} className="sr-only">
              {text.treeTitle}
            </h2>
            {catalog === null ? (
              <div aria-hidden className="flex gap-2 overflow-hidden xl:flex-col">
                {[0, 1, 2].map((n) => (
                  <Skeleton
                    key={n}
                    className="h-11 w-36 shrink-0 rounded-full xl:h-16 xl:w-full xl:rounded-lg"
                  />
                ))}
              </div>
            ) : total > 0 ? (
              <CourseCatalogTree
                courses={courses}
                upcoming={upcoming}
                holdings={holdings}
                selectedSlug={selected}
                selectedUpcoming={shownUpcoming?.slug ?? null}
              />
            ) : null}
          </nav>
          <section aria-label={text.listTitle} className="min-w-0">
            {state.status === 'loading' || waitingUpcoming ? (
              // Del alto de la ventana, para que el pie no se vea aquí arriba y salte cuando llegan los cursos
              <div role="status" aria-live="polite" className="flex min-h-dvh flex-col gap-5">
                <span className="sr-only">{shared.loading}</span>
                <Skeleton className="h-36 w-full rounded-lg" />
                <Skeleton className="h-64 w-full rounded-lg" />
              </div>
            ) : null}
            {catalog !== null && total === 0 && selected === null && !waitingUpcoming ? (
              <EmptyState title={shared.emptyTitle} description={shared.emptyBody} />
            ) : null}
            {catalog !== null && shownUpcoming !== null ? (
              <UpcomingCoursePanel
                key={shownUpcoming.slug}
                course={shownUpcoming}
                catalog={catalog}
                access={access ?? NO_ACCESS}
                now={now()}
                supportEnabled={detail?.supportEnabled ?? isFeatureEnabled('courseSupport')}
                {...(detail?.supportApi ? { supportApi: detail.supportApi } : {})}
                {...waitlist}
              />
            ) : null}
            {catalog !== null && selected !== null && !waitingUpcoming ? (
              <CourseScreen
                embedded
                subjectSlug={selected}
                loadCatalog={loadedCatalog}
                loadAccess={loadedAccess}
                now={now}
                quizzes={
                  courses.find((course) => course.subject.slug === selected)?.quizzes ?? null
                }
                {...detail}
              />
            ) : null}
          </section>
        </div>
      )}
      {catalog !== null ? <PurchaseTrustStrip {...trust} /> : null}
    </div>
  );
}
