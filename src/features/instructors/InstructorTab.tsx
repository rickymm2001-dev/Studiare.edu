// Pestaña Instructor de la ficha de curso. Muestra al instructor de la materia, con foto, nombre, su línea y el
// enlace a su perfil completo. La ficha solo la monta con la bandera instructorProfiles prendida. Sin perfil publicado
// dice que todavía no hay uno, y un fallo no rompe la ficha. InstructorCard es la misma persona en chico, bajo el carrito, y sin
// perfil no se pinta. La tienda lee al instructor una vez y pasa el resultado a InstructorDetails y a InstructorCard
import { useCallback } from 'react';
import { Link } from 'react-router';
import { useLoaded, type Loaded } from '@/features/store/useLoaded';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { Button } from '@/ui/components/button';
import { Skeleton } from '@/ui/components/skeleton';
import { VerifiedBadge } from '@/ui/components/verified-badge';
import { InstructorPhoto } from './InstructorPhoto';
import {
  defaultLoadSubjectInstructor,
  type InstructorCardView,
  type LoadSubjectInstructorView,
  type SubjectCardResult,
} from './loaders';
import { instructorPath } from './paths';

const text = instructorsLaneText.tab;

/** Foto o iniciales, nombre con la palomita de perfil publicado y su línea */
function InstructorIdentity({
  instructor,
  className,
}: {
  instructor: InstructorCardView;
  className: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3.5">
      <InstructorPhoto
        name={instructor.displayName}
        url={instructor.photoUrl}
        className={className}
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="m-0 flex min-w-0 items-center gap-1.5 text-lg leading-snug font-bold text-heading">
          <span className="min-w-0 break-words">{instructor.displayName}</span>
          <VerifiedBadge label={instructorsLaneText.verified} />
        </p>
        {instructor.tagline ? (
          <p className="m-0 text-sm text-fg-muted">{instructor.tagline}</p>
        ) : null}
      </div>
    </div>
  );
}

export function InstructorTab({
  subjectId,
  load = defaultLoadSubjectInstructor,
}: {
  subjectId: string;
  load?: LoadSubjectInstructorView;
}) {
  const loader = useCallback(() => load(subjectId), [load, subjectId]);
  const { state } = useLoaded(loader);
  return <InstructorDetails state={state} />;
}

/** Lo que va dentro de la pestaña, con la lectura ya hecha por quien la monta */
export function InstructorDetails({ state }: { state: Loaded<SubjectCardResult> }) {
  if (state.status === 'loading') {
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-3">
        <span className="sr-only">{text.loading}</span>
        <Skeleton className="size-20 rounded-full" />
        <Skeleton className="h-6 w-1/2" />
      </div>
    );
  }
  if (state.status === 'error' || !state.value.ok) {
    return <p className="m-0 text-sm text-fg-muted">{text.error}</p>;
  }
  const instructor = state.value.instructor;
  if (!instructor) return <p className="m-0 text-sm text-fg-muted">{text.empty}</p>;
  return (
    <section aria-labelledby="instructor-del-curso" className="flex flex-col gap-4">
      <h2 id="instructor-del-curso" className="m-0 text-lg font-bold text-heading">
        {text.title}
      </h2>
      <InstructorIdentity instructor={instructor} className="size-20 shrink-0 text-2xl" />
      <Button asChild variant="tint" className="self-start">
        <Link
          to={instructorPath(instructor.slug)}
          aria-label={text.seeProfileOf(instructor.displayName)}
        >
          {text.seeProfile}
        </Link>
      </Button>
    </section>
  );
}

/**
 * Quién da el curso, en chico, bajo la caja Tu carrito. Mientras carga aparta su lugar. Con un fallo o sin perfil
 * publicado no se pinta
 */
export function InstructorCard({ state }: { state: Loaded<SubjectCardResult> }) {
  if (state.status === 'loading') {
    return (
      <div
        aria-hidden
        data-instructor-loading=""
        className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface p-5"
      >
        <Skeleton className="h-6 w-2/3" />
        <div className="flex items-center gap-3.5">
          <Skeleton className="size-14 shrink-0 rounded-full" />
          <Skeleton className="h-6 min-w-0 flex-1" />
        </div>
        <Skeleton className="h-9 w-1/2" />
      </div>
    );
  }
  const instructor = state.status === 'ready' && state.value.ok ? state.value.instructor : null;
  if (!instructor) return null;
  return (
    <section
      aria-labelledby="quien-da-el-curso"
      data-instructor-card=""
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface p-5"
    >
      <h2 id="quien-da-el-curso" className="m-0 text-base font-bold text-heading">
        {text.title}
      </h2>
      <InstructorIdentity instructor={instructor} className="size-14 shrink-0 text-lg" />
      <Link
        to={instructorPath(instructor.slug)}
        aria-label={text.seeProfileOf(instructor.displayName)}
        className="inline-flex min-h-touch items-center self-start xl:min-h-9 text-sm font-semibold text-primary-ink underline underline-offset-4 hover:decoration-2"
      >
        {text.seeProfile}
      </Link>
    </section>
  );
}
