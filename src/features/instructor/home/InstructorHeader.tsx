// El encabezado de Resumen. La foto, el nombre con su palomita si ya lo revisaron, su línea y los dos botones. Sin perfil
// público manda el nombre de la cuenta. Ver mi página solo sale cuando la página existe
import { BookOpen, Eye, Plus } from 'lucide-react';
import { useContext } from 'react';
import { Link } from 'react-router';
import { useSession } from '@/app/session';
import { DataContext } from '@/data/context';
import { InstructorPhoto } from '@/features/instructors/InstructorPhoto';
import { instructorPath } from '@/features/instructors/paths';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { panelHomeText } from '@/i18n/lanes/panelHome';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { Button } from '@/ui/components/button';
import { Skeleton } from '@/ui/components/skeleton';
import { VerifiedBadge } from '@/ui/components/verified-badge';
import { cn } from '@/ui/cn';
import { openCourseForm } from '../courseList';
import type { HomeProfile } from './homeData';
import { SURFACE } from './surface';
import type { ReadingState } from './useReading';
import { isVerified } from './verified';

const text = panelHomeText.instructor.header;

export function InstructorHeader({
  state,
  courses,
}: {
  state: ReadingState<HomeProfile>;
  /** Cuántos cursos tiene. null mientras no se sabe */
  courses: number | null;
}) {
  const profile = state.status === 'ready' ? state.value.profile : null;
  // Sin los datos de la cuenta alrededor no hay de dónde leer el nombre
  const withAccount = useContext(DataContext) !== null;
  return (
    <section
      aria-label={text.label}
      className={cn(SURFACE, 'flex flex-wrap items-center gap-x-4 gap-y-3')}
    >
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-4">
        {state.status === 'loading' ? (
          <>
            <Skeleton className="size-14 shrink-0 rounded-full" />
            <Skeleton className="w-40" />
          </>
        ) : profile ? (
          <Identity
            name={profile.displayName}
            photo={profile.photoUrl}
            tagline={profile.tagline}
            verified={isVerified(profile)}
          />
        ) : withAccount ? (
          <AccountIdentity />
        ) : (
          <Identity name={text.noName} />
        )}
      </div>
      {courses ? (
        <span className="inline-flex items-center gap-1.5 text-sm text-fg-muted tabular-nums sm:mr-2">
          <BookOpen aria-hidden strokeWidth={1.75} className="size-4.5" />
          {text.courses(courses)}
        </span>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {profile?.published ? (
          <Button asChild variant="secondary">
            <Link to={instructorPath(profile.slug)}>
              <Eye aria-hidden />
              {text.page}
            </Link>
          </Button>
        ) : null}
        <Button asChild variant="secondary">
          <Link to={panelsNav.paths.instructorCourses} state={openCourseForm}>
            <Plus aria-hidden />
            {courses === 0 ? text.createFirst : text.create}
          </Link>
        </Button>
      </div>
    </section>
  );
}

function AccountIdentity() {
  const session = useSession();
  return <Identity name={session.status === 'ready' ? session.user.alias : text.noName} />;
}

function Identity({
  name,
  photo = null,
  tagline = '',
  verified = false,
}: {
  name: string;
  photo?: string | null;
  tagline?: string;
  verified?: boolean;
}) {
  return (
    <>
      <InstructorPhoto name={name} url={photo} className="size-14 shrink-0 text-lg" />
      <div className="flex min-w-0 flex-col">
        <div className="flex min-w-0 items-center gap-1.5">
          <h2 className="m-0 min-w-0 text-2xl font-extrabold tracking-tight break-words text-heading">
            {name}
          </h2>
          {verified ? <VerifiedBadge label={instructorsLaneText.verified} /> : null}
        </div>
        {tagline === '' ? null : <p className="m-0 text-base text-fg-muted">{tagline}</p>}
      </div>
    </>
  );
}
