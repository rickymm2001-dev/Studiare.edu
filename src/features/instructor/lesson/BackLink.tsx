// El enlace de volver, arriba del título. El mismo de la página del curso
import { ArrowLeft } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { fromLesson } from '../course/lessonReturn';

export function BackLink({
  to,
  lessonId,
  children,
}: {
  to: string;
  /** La clase que se deja, para que el curso enseñe su renglón al volver */
  lessonId?: string;
  children: string;
}) {
  // De qué panel se llegó viaja de ida y de vuelta
  const navState: unknown = useLocation().state;
  return (
    <Link
      to={to}
      state={lessonId === undefined ? navState : fromLesson(navState, lessonId)}
      className="inline-flex min-h-8 items-center gap-1.5 rounded-full pr-2 text-sm font-semibold text-primary-ink hover:underline pointer-coarse:min-h-touch"
    >
      <ArrowLeft aria-hidden className="size-4 shrink-0" />
      {children}
    </Link>
  );
}
