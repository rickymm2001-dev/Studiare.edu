// Cuánto lleva visto el alumno de cada curso, en anillos. Cuenta solo las clases que tiene, no las del curso entero, y es
// el mismo porcentaje de Mis cursos y de Inicio. Carga y falla por su cuenta, sin tumbar el resto de Cómo vas
import { ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { defaultLoadCourseLessons, type LoadCourseLessons } from '@/features/store/loaders';
import { courseProgress } from '@/features/store/myCoursesView';
import { catalogPath, myCoursesPath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { useResolvedSubjects } from '@/features/store/useResolvedSubjects';
import { accessLaneText } from '@/i18n/lanes/access';
import { progressStudentText } from '@/i18n/lanes/progressStudent';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import { ProgressRing } from '@/ui/components/progress-ring';
import { SkeletonRows } from '@/ui/components/skeleton';

const text = progressStudentText.courses;

export function CourseRings({
  load = defaultLoadCourseLessons,
  className,
}: {
  load?: LoadCourseLessons;
  className?: string;
}) {
  const { state, retry } = useLoaded(load);
  const server = useMemo(
    () => (state.status === 'ready' && state.value.ok ? state.value.courses.subjects : []),
    [state],
  );
  const subjects = useResolvedSubjects(server);
  const reason = state.status === 'ready' && !state.value.ok ? state.value.reason : null;
  // Volver a cargar no pasa la cuenta a este dispositivo. Sin sesión de la nube no hay cursos que contar, y no es una falla
  const elsewhere = reason === 'device';
  const failed = state.status === 'error' || (reason !== null && reason !== 'unauthorized');
  return (
    <Card aria-labelledby="progreso-cursos" className={className}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4">
        <CardTitle id="progreso-cursos" className="m-0">
          {text.title}
        </CardTitle>
        {subjects.length > 0 ? (
          <Link
            to={myCoursesPath}
            className="-my-2.5 inline-flex min-h-touch items-center gap-1 text-sm font-semibold text-primary-ink hover:underline lg:-my-1.5 lg:min-h-9"
          >
            {text.seeAll}
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        ) : null}
      </div>
      {state.status === 'loading' ? (
        <SkeletonRows label={text.loading} rows={2} rowClassName="h-14" />
      ) : elsewhere ? (
        <div className="flex flex-col items-start gap-2">
          <p className="m-0 text-sm text-fg-muted">{text.device}</p>
          <Button asChild variant="secondary" size="sm" className="max-lg:min-h-touch">
            <Link to={accessLaneText.paths.devices}>{text.deviceCta}</Link>
          </Button>
        </div>
      ) : failed ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="m-0 text-sm text-danger">
            {text.failed}
          </p>
          <Button variant="ghost" size="sm" className="max-lg:min-h-touch" onClick={retry}>
            {text.retry}
          </Button>
        </div>
      ) : subjects.length === 0 ? (
        <div className="flex flex-col items-start gap-2">
          <p className="m-0 text-sm text-fg-muted">{text.empty}</p>
          <Button asChild variant="secondary" size="sm" className="max-lg:min-h-touch">
            <Link to={catalogPath}>{text.emptyCta}</Link>
          </Button>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {subjects.map((subject) => {
            const percent = courseProgress(subject);
            return (
              <li key={subject.id} className="flex items-center gap-4">
                <ProgressRing
                  percent={percent}
                  label={text.ring(subject.title, percent)}
                  size={64}
                />
                <Link
                  to={myCoursesPath}
                  className="inline-flex min-h-touch min-w-0 items-center text-base font-semibold text-fg hover:underline"
                >
                  {subject.title}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
