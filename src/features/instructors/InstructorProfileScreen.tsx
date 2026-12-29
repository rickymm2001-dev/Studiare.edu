// Perfil público de un instructor (/instructores/:slug). Foto, nombre, una línea, semblanza, disciplina, cédula,
// universidad y sus cursos publicados, con enlace a cada ficha. Solo trae lo que el administrador autorizó. Se lee sin
// sesión. Solo con la bandera instructorProfiles prendida. Apagada dice que no encontró al instructor y no pide nada a la
// nube
import { Star } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { ViewBarLabel } from '@/app/layout/ViewBar';
import { isFeatureEnabled } from '@/config/featureFlags';
import { EXTRA_KEYS } from '@/data/instructor/extras';
import { LoadFailed } from '@/features/store/parts';
import { blockPath, catalogPath, coursePath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { Avatar } from '@/ui/components/avatar';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Skeleton } from '@/ui/components/skeleton';
import { EmptyState } from '@/ui/states/states';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import {
  defaultLoadInstructor,
  defaultLoadInstructorReviews,
  type InstructorReviewsResult,
  type LoadInstructor,
  type LoadInstructorReviews,
} from './loaders';

const text = instructorsLaneText.page;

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
        <Skeleton className="size-28 rounded-full" />
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-32 w-full" />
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
              title: course.subjectTitle,
              to: coursePath(course.subjectSlug),
              note: null,
            },
          ]),
        ).values(),
      ]
    : instructor.courses.map((course) => ({
        key: `${course.subjectSlug}/${course.blockSlug}`,
        title: course.blockTitle,
        to: blockPath(course.subjectSlug, course.blockSlug),
        note: text.courseOf(course.subjectTitle),
      }));
  const subjectSlugs = [...new Set(instructor.courses.map((course) => course.subjectSlug))];

  return (
    // Lámina 7 del PPT de vistas, editada el 16 y el 28 de diciembre de 2026. En la barra ¿Quiénes somos?, y abajo la
    // foto grande a la izquierda y, a la derecha, el nombre con sus estrellas, la semblanza y su formación. Debajo, una
    // raya, Sus reseñas y Sus cursos
    <>
      <ViewBarLabel>{text.barTitle}</ViewBarLabel>
      <title>{t.app.documentTitle(text.documentTitle(instructor.displayName))}</title>
      <div className="flex min-w-0 flex-col gap-6 sm:flex-row sm:items-start lg:gap-8 lg:pt-4">
        <Avatar
          name={instructor.displayName}
          src={instructor.photoUrl}
          className="size-32 shrink-0 text-3xl lg:size-[10.5rem]"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-3 lg:pt-1">
          <div className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <h1
                tabIndex={-1}
                className="m-0 text-[1.375rem] leading-tight font-extrabold tracking-[-0.44px] break-words text-heading outline-none"
              >
                {instructor.displayName}
              </h1>
              {reviewsEnabled ? <InstructorRating reviews={reviews} /> : null}
            </div>
          </div>
          <p className="m-0 max-w-[60rem] text-sm leading-relaxed whitespace-pre-line text-fg">
            {instructor.bio.trim() || text.aboutEmpty}
          </p>
          {facts.length > 0 ? (
            <dl className="m-0 mt-2 flex flex-col gap-1 text-sm text-fg">
              {facts.map(([label, value]) => (
                <div key={label} className="min-w-0 break-words">
                  <dt className="inline font-bold">{text.factLabel(label)}</dt>{' '}
                  <dd className="m-0 inline">{value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </div>

      <hr className="my-0 border-0 border-t border-line" />

      <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,658fr)_minmax(0,274fr)] lg:items-start lg:gap-x-[2.6rem]">
        {reviewsEnabled ? (
          <section aria-labelledby="resenas-instructor" className="flex min-w-0 flex-col gap-3">
            <h2 id="resenas-instructor" className="m-0 text-base font-extrabold text-heading">
              {text.reviewsTitle}
            </h2>
            <InstructorReviewList reviews={reviews} />
          </section>
        ) : (
          <div aria-hidden className="max-lg:hidden" />
        )}
        <section aria-labelledby="cursos-instructor" className="flex min-w-0 flex-col gap-3">
          <h2 id="cursos-instructor" className="m-0 text-base font-extrabold text-heading">
            {text.coursesTitle}
          </h2>
          <Card lift={false} className="min-h-20 p-0">
            {courses.length === 0 ? (
              <p className="m-0 p-4 text-sm text-fg-muted">{text.coursesEmpty}</p>
            ) : (
              <ul className="m-0 flex list-none flex-col p-0">
                {courses.map((course) => (
                  <li key={course.key}>
                    <Link
                      to={course.to}
                      className="flex min-h-11 flex-col justify-center gap-0.5 rounded-[inherit] px-4 py-3 hover:bg-muted"
                    >
                      <span className="font-semibold text-primary-ink underline underline-offset-4">
                        {course.title}
                      </span>
                      {course.note ? (
                        <span className="text-sm text-fg-muted">{course.note}</span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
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

/** Cinco estrellas con el promedio y, entre paréntesis, cuántas reseñas tiene. Sin reseñas no sale */
function InstructorRating({ reviews }: { reviews: ReviewsState }) {
  if (!reviews?.ok || reviews.count === 0) return null;
  const filled = Math.round(reviews.average);
  return (
    <p className="m-0 flex items-center gap-1.5">
      <span
        role="img"
        aria-label={text.ratingLabel(reviews.average, reviews.count)}
        className="flex"
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            aria-hidden
            strokeWidth={1.5}
            className={cn('size-7', star <= filled ? 'fill-[#ffc000] text-[#ffc000]' : 'text-line')}
          />
        ))}
      </span>
      <span aria-hidden className="text-xs text-fg-muted">
        ({reviews.count})
      </span>
    </p>
  );
}

function InstructorReviewList({ reviews }: { reviews: ReviewsState }) {
  const box = 'min-h-20 rounded-[10px] border border-line bg-surface';
  if (reviews === null) return <Skeleton className="h-20 w-full" />;
  if (!reviews.ok)
    return <p className={cn(box, 'm-0 p-4 text-sm text-fg-muted')}>{text.reviewsError}</p>;
  if (reviews.reviews.length === 0)
    return <p className={cn(box, 'm-0 p-4 text-sm text-fg-muted')}>{text.reviewsEmpty}</p>;
  return (
    <ul className={cn(box, 'm-0 flex list-none flex-col divide-y divide-line p-0')}>
      {reviews.reviews.map((review, position) => (
        <li
          key={`${review.updatedAt}-${String(position)}`}
          className="flex flex-col gap-1 px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span role="img" aria-label={text.starsLabel(review.rating)} className="text-[#d49b00]">
              {'★'.repeat(review.rating)}
              <span className="text-fg-muted">{'☆'.repeat(5 - review.rating)}</span>
            </span>
            <span className="font-semibold text-fg">{review.displayName}</span>
            <span className="text-fg-muted">{text.reviewOf(review.courseTitle)}</span>
          </div>
          {review.body ? (
            <p className="m-0 text-sm whitespace-pre-line text-fg">{review.body}</p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
