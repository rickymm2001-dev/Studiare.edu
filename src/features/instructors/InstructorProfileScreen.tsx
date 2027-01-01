// Perfil público de un instructor (/instructores/:slug). Foto, nombre, una línea, semblanza, disciplina, cédula,
// universidad y sus cursos publicados, con enlace a cada ficha. Solo trae lo que el administrador autorizó. Se lee sin
// sesión. Solo con la bandera instructorProfiles prendida. Apagada dice que no encontró al instructor y no pide nada a la
// nube
import { ChevronRight, GraduationCap, Star } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { ViewBarLabel } from '@/app/layout/ViewBar';
import { isFeatureEnabled } from '@/config/featureFlags';
import { EXTRA_KEYS } from '@/data/instructor/extras';
import { subjectLook } from '@/features/catalog/next/subjectLook';
import { StoreBackLink, LoadFailed } from '@/features/store/parts';
import { blockPath, catalogPath, coursePath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { Button } from '@/ui/components/button';
import { Skeleton } from '@/ui/components/skeleton';
import { SubjectTile } from '@/ui/components/subject-tile';
import { VerifiedBadge } from '@/ui/components/verified-badge';
import { EmptyState } from '@/ui/states/states';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { InstructorPhoto } from './InstructorPhoto';
import {
  defaultLoadInstructor,
  defaultLoadInstructorReviews,
  type InstructorReviewsResult,
  type LoadInstructor,
  type LoadInstructorReviews,
} from './loaders';

const text = instructorsLaneText.page;
const box = 'rounded-lg border border-line bg-surface';

export interface InstructorProfileScreenProps {
  load?: LoadInstructor;
  slug?: string;
  /** Se pasa en pruebas. Por omisión lee la bandera instructorProfiles */
  enabled?: boolean;
  /** Las reseñas de sus cursos. Por omisión las manda la bandera courseReviews */
  reviewsEnabled?: boolean;
  loadReviews?: LoadInstructorReviews;
  /** Con el carrito por curso, Sus cursos lista materias. Por omisión lo manda la bandera courseCart */
  courseCart?: boolean;
}

export function InstructorProfileScreen({
  load = defaultLoadInstructor,
  slug,
  enabled = isFeatureEnabled('instructorProfiles'),
  reviewsEnabled = isFeatureEnabled('courseReviews'),
  loadReviews = defaultLoadInstructorReviews,
  courseCart = isFeatureEnabled('courseCart'),
}: InstructorProfileScreenProps) {
  const [reviews, setReviews] = useState<ReviewsState>(null);
  const params = useParams();
  const key = slug ?? params.slug ?? '';
  const loader = useCallback(
    () => (enabled ? load(key) : Promise.resolve({ ok: true as const, instructor: null })),
    [enabled, load, key],
  );
  const { state, retry } = useLoaded(loader);

  if (state.status === 'loading') {
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-6">
        <ViewBarLabel>{text.barTitle}</ViewBarLabel>
        <span className="sr-only">{text.loading}</span>
        <Skeleton className="h-48 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }
  if (state.status === 'error' || !state.value.ok) {
    return (
      <>
        <ScreenHeader title={text.errorTitle} />
        <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />
      </>
    );
  }
  const instructor = state.value.instructor;
  if (!instructor) {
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

  // Solo lo que dio y el administrador autorizó
  const facts = (
    [
      ...EXTRA_KEYS.map((key) => [text.extras[key], instructor.extras[key] ?? null]),
      [text.discipline, instructor.discipline],
      [text.license, instructor.license],
      [text.university, instructor.university],
    ] as [string, string | null][]
  ).flatMap(([label, value]) => (value === null ? [] : [[label, value] as const]));

  // Con el carrito por curso, un curso es la materia completa. Si no, cada bloque es un curso
  const courses = courseCart
    ? [
        ...new Map(
          instructor.courses.map((course) => [
            course.subjectSlug,
            {
              key: course.subjectSlug,
              slug: course.subjectSlug,
              title: course.subjectTitle,
              to: coursePath(course.subjectSlug),
              // Solo las unidades, que es lo que trae el perfil. Las clases no vienen
              note: courseCatalogLaneText.card.units(
                instructor.courses.filter((other) => other.subjectSlug === course.subjectSlug)
                  .length,
              ),
            },
          ]),
        ).values(),
      ]
    : instructor.courses.map((course) => ({
        key: `${course.subjectSlug}/${course.blockSlug}`,
        slug: course.subjectSlug,
        title: course.blockTitle,
        to: blockPath(course.subjectSlug, course.blockSlug),
        note: text.courseOf(course.subjectTitle),
      }));
  const subjectSlugs = [...new Set(instructor.courses.map((course) => course.subjectSlug))];

  return (
    // En la barra ¿Quiénes somos?. Arriba su tarjeta, con una banda en pastel, la foto encima, su nombre, sus reseñas y cuántos cursos da.
    // Abajo, a la izquierda su semblanza y su formación, y a la derecha sus cursos y sus reseñas
    <>
      <ViewBarLabel>{text.barTitle}</ViewBarLabel>
      <title>{t.app.documentTitle(text.documentTitle(instructor.displayName))}</title>
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-col items-start gap-1">
          <StoreBackLink />
          {/* En el teléfono no hay barra de la vista que lo diga */}
          <p className="screen-title m-0 lg:hidden">{text.barTitle}</p>
        </div>
        <header className="overflow-hidden rounded-lg border border-line bg-surface">
          <div aria-hidden className="h-20 bg-primary-soft" />
          <div className="flex min-w-0 flex-col gap-3 px-5 pb-5 sm:flex-row sm:items-end sm:gap-5 sm:px-7">
            <InstructorPhoto
              name={instructor.displayName}
              url={instructor.photoUrl}
              className="-mt-14 size-28 shrink-0 text-3xl ring-4 lg:size-32"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:pt-4">
              <div className="flex min-w-0 items-center gap-2">
                <h1
                  tabIndex={-1}
                  className="m-0 min-w-0 text-3xl leading-tight font-extrabold tracking-tight break-words text-heading outline-none"
                >
                  {instructor.displayName}
                </h1>
                <VerifiedBadge label={instructorsLaneText.verified} className="size-6" />
              </div>
              {/* A la vista, porque la palomita sola se lee como cédula comprobada. El icono ya lo dice al lector */}
              <p aria-hidden className="m-0 text-sm text-fg-muted">
                {instructorsLaneText.verified}
              </p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-fg">
                {reviewsEnabled ? <InstructorRating reviews={reviews} /> : null}
                {courses.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5">
                    <GraduationCap aria-hidden className="size-4 shrink-0 text-primary-ink" />
                    {text.courseCount(courses.length)}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </header>

        <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
          <div className={cn(box, 'flex flex-col gap-5 p-5 sm:p-6')}>
            <section aria-labelledby="sobre-instructor" className="min-w-0">
              <h2 id="sobre-instructor" className="m-0 mb-2 text-xl font-bold text-heading">
                {text.aboutTitle}
              </h2>
              <p className="m-0 max-w-prose text-lg leading-relaxed break-words whitespace-pre-line text-fg">
                {instructor.bio.trim() || text.aboutEmpty}
              </p>
            </section>
            {facts.length > 0 ? (
              <section
                aria-labelledby="formacion-instructor"
                className="min-w-0 border-t border-line pt-5"
              >
                <h2 id="formacion-instructor" className="m-0 mb-3 text-xl font-bold text-heading">
                  {text.factsTitle}
                </h2>
                <dl className="m-0 grid gap-x-6 gap-y-4 sm:grid-cols-2">
                  {facts.map(([label, value]) => (
                    <div key={label} className="min-w-0 break-words">
                      <dt className="text-sm text-fg-muted">{label}</dt>
                      <dd className="m-0 text-base leading-relaxed font-semibold text-fg">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <section aria-labelledby="cursos-instructor" className="flex min-w-0 flex-col gap-2.5">
              <h2 id="cursos-instructor" className="m-0 text-xl font-bold text-heading">
                {text.coursesTitle}
              </h2>
              {courses.length === 0 ? (
                <p className="m-0 text-base text-fg-muted">{text.coursesEmpty}</p>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {courses.map((course) => {
                    const look = subjectLook(course.slug);
                    return (
                      <li key={course.key}>
                        <Link
                          to={course.to}
                          className="press flex min-h-16 items-center gap-3 rounded-lg border border-line bg-surface p-3 no-underline hover:border-indicator hover:bg-primary-soft"
                        >
                          <SubjectTile tone={look.tone} icon={look.icon} size="lg" />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="text-lg leading-snug font-bold text-fg">
                              {course.title}
                            </span>
                            {course.note ? (
                              <span className="text-sm text-fg-muted">{course.note}</span>
                            ) : null}
                          </span>
                          <ChevronRight aria-hidden className="size-5 shrink-0 text-fg-muted" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            {reviewsEnabled ? (
              <section aria-labelledby="resenas-instructor" className={cn(box, 'min-w-0 p-5')}>
                <h2 id="resenas-instructor" className="m-0 mb-3 text-xl font-bold text-heading">
                  {text.reviewsTitle}
                </h2>
                <InstructorReviewList reviews={reviews} />
              </section>
            ) : null}
          </div>
        </div>
      </div>
      <ReviewsLoader
        key={subjectSlugs.join(',')}
        enabled={reviewsEnabled}
        slugs={subjectSlugs}
        load={loadReviews}
        onLoaded={setReviews}
      />
    </>
  );
}

type ReviewsState = InstructorReviewsResult | null;

/** Pide las reseñas de sus materias y las sube a la pantalla. No pinta nada */
function ReviewsLoader({
  enabled,
  slugs,
  load,
  onLoaded,
}: {
  enabled: boolean;
  slugs: readonly string[];
  load: LoadInstructorReviews;
  onLoaded: (state: ReviewsState) => void;
}) {
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    load(slugs).then(
      (result) => {
        if (!stopped) onLoaded(result);
      },
      () => {
        if (!stopped) onLoaded({ ok: false, reason: 'failed' });
      },
    );
    return () => {
      stopped = true;
    };
    // Las materias ya van en la llave del componente
    // eslint-disable-next-line react-hooks/exhaustive-deps -- slugs cambia con la llave
  }, [enabled, load, onLoaded]);
  return null;
}

function Stars({ rating, label }: { rating: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          aria-hidden
          strokeWidth={1.75}
          className={cn('size-4', star <= rating ? 'fill-star text-warning' : 'text-fg-muted')}
        />
      ))}
    </span>
  );
}

/** Cinco estrellas con el promedio y cuántas reseñas tiene. Sin reseñas no sale */
function InstructorRating({ reviews }: { reviews: ReviewsState }) {
  if (!reviews?.ok || reviews.count === 0) return null;
  const label = text.ratingLabel(reviews.average, reviews.count);
  return (
    <span className="inline-flex items-center gap-1.5">
      <Stars rating={Math.round(reviews.average)} label={label} />
      <span aria-hidden>{label}</span>
    </span>
  );
}

function InstructorReviewList({ reviews }: { reviews: ReviewsState }) {
  if (reviews === null) return <Skeleton className="h-20 w-full" />;
  if (!reviews.ok) return <p className="m-0 text-base text-fg-muted">{text.reviewsError}</p>;
  if (reviews.reviews.length === 0)
    return <p className="m-0 text-base text-fg-muted">{text.reviewsEmpty}</p>;
  return (
    <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
      {reviews.reviews.map((review, position) => (
        <li
          key={`${review.updatedAt}-${String(position)}`}
          className="flex flex-col gap-1.5 py-4 first:pt-0 last:pb-0"
        >
          <Stars rating={review.rating} label={text.starsLabel(review.rating)} />
          {review.body ? (
            <p className="m-0 text-base leading-relaxed break-words whitespace-pre-line text-fg">
              {review.body}
            </p>
          ) : null}
          <p className="m-0 text-sm text-fg-muted">
            <span className="font-semibold text-fg">{review.displayName}</span>{' '}
            <span>{text.reviewOf(review.courseTitle)}</span>
          </p>
        </li>
      ))}
    </ul>
  );
}
