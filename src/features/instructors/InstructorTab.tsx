// Pestaña Instructor de la ficha de curso. Muestra al instructor de la materia, con foto, nombre, su línea y el
// enlace a su perfil completo. La ficha solo la monta con la bandera instructorProfiles prendida. Sin perfil publicado
// dice que todavía no hay uno, y un fallo no rompe la ficha
import { useCallback } from 'react';
import { Link } from 'react-router';
import { useLoaded } from '@/features/store/useLoaded';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { Avatar } from '@/ui/components/avatar';
import { Skeleton } from '@/ui/components/skeleton';
import { defaultLoadSubjectInstructor, type LoadSubjectInstructorView } from './loaders';
import { instructorPath } from './paths';

const text = instructorsLaneText.tab;

export function InstructorTab({
  subjectId,
  load = defaultLoadSubjectInstructor,
}: {
  subjectId: string;
  load?: LoadSubjectInstructorView;
}) {
  const loader = useCallback(() => load(subjectId), [load, subjectId]);
  const { state } = useLoaded(loader);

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
      <h2
        id="instructor-del-curso"
        className="m-0 text-base font-extrabold tracking-[-0.32px] text-heading"
      >
        {text.title}
      </h2>
      <div className="flex min-w-0 items-center gap-4">
        <Avatar
          name={instructor.displayName}
          src={instructor.photoUrl}
          className="size-20 shrink-0 text-2xl"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="m-0 text-[0.875rem] font-bold text-heading">{instructor.displayName}</p>
          {instructor.tagline ? (
            <p className="m-0 text-xs text-fg-muted">{instructor.tagline}</p>
          ) : null}
        </div>
      </div>
      <Link
        to={instructorPath(instructor.slug)}
        aria-label={text.seeProfileOf(instructor.displayName)}
        className="inline-flex min-h-11 items-center self-start font-semibold text-primary-ink underline underline-offset-4"
      >
        {text.seeProfile}
      </Link>
    </section>
  );
}
