// Perfil público de un instructor (/instructores/:slug). Foto, nombre, una línea, semblanza, disciplina, cédula,
// universidad y sus cursos publicados, con enlace a cada ficha. Solo trae lo que el administrador autorizó. Se lee sin
// sesión. Solo con la bandera instructorProfiles prendida. Apagada dice que no encontró al instructor y no pide nada a la
// nube
import { useCallback } from 'react';
import { Link, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled } from '@/config/featureFlags';
import { LoadFailed } from '@/features/store/parts';
import { blockPath, catalogPath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { Avatar } from '@/ui/components/avatar';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Skeleton } from '@/ui/components/skeleton';
import { EmptyState } from '@/ui/states/states';
import { defaultLoadInstructor, type LoadInstructor } from './loaders';

const text = instructorsLaneText.page;

export interface InstructorProfileScreenProps {
  load?: LoadInstructor;
  slug?: string;
  /** Se pasa en pruebas. Por omisión lee la bandera instructorProfiles */
  enabled?: boolean;
}

export function InstructorProfileScreen({
  load = defaultLoadInstructor,
  slug,
  enabled = isFeatureEnabled('instructorProfiles'),
}: InstructorProfileScreenProps) {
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
      [text.discipline, instructor.discipline],
      [text.license, instructor.license],
      [text.university, instructor.university],
    ] as const
  ).filter(([, value]) => value !== null);

  return (
    <>
      <div className="flex min-w-0 flex-col gap-5 rounded-[10px] border border-line bg-cream p-5 sm:flex-row sm:items-center lg:p-8">
        <Avatar
          name={instructor.displayName}
          src={instructor.photoUrl}
          className="size-28 shrink-0 text-3xl"
        />
        <ScreenHeader
          title={instructor.displayName}
          documentTitle={text.documentTitle(instructor.displayName)}
          kicker={text.role}
          {...(instructor.tagline ? { description: instructor.tagline } : {})}
        />
      </div>
      <div className="mt-8 grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <section aria-labelledby="sobre-instructor" className="flex flex-col gap-3">
          <h2 id="sobre-instructor" className="m-0 text-xl font-extrabold text-heading">
            {text.aboutTitle}
          </h2>
          <p className="m-0 max-w-prose whitespace-pre-line text-base leading-relaxed text-fg">
            {instructor.bio.trim() || text.aboutEmpty}
          </p>
        </section>
        <div className="flex min-w-0 flex-col gap-8">
          {facts.length > 0 ? (
            <section aria-labelledby="formacion-instructor" className="flex flex-col gap-3">
              <h2 id="formacion-instructor" className="m-0 text-xl font-extrabold text-heading">
                {text.factsTitle}
              </h2>
              <dl className="m-0 flex flex-col gap-3">
                {facts.map(([label, value]) => (
                  <div key={label} className="flex min-w-0 flex-col">
                    <dt className="text-sm text-fg-muted">{label}</dt>
                    <dd className="m-0 font-semibold break-words text-fg">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
          <section aria-labelledby="cursos-instructor" className="flex flex-col gap-3">
            <h2 id="cursos-instructor" className="m-0 text-xl font-extrabold text-heading">
              {text.coursesTitle}
            </h2>
            {instructor.courses.length === 0 ? (
              <p className="m-0 text-sm text-fg-muted">{text.coursesEmpty}</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {instructor.courses.map((course) => (
                  <li key={`${course.subjectSlug}/${course.blockSlug}`}>
                    <Card lift={false} className="p-0">
                      <Link
                        to={blockPath(course.subjectSlug, course.blockSlug)}
                        className="flex min-h-11 flex-col gap-1 rounded-[inherit] p-4 hover:bg-muted"
                      >
                        <span className="font-semibold text-primary-ink underline underline-offset-4">
                          {course.blockTitle}
                        </span>
                        <span className="text-sm text-fg-muted">
                          {text.courseOf(course.subjectTitle)}
                        </span>
                      </Link>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
