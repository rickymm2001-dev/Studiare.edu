// Un apartado de la clase, con su título y una línea que lo explica
import { useId, type ReactNode } from 'react';
import { cn } from '@/ui/cn';

export function LessonSection({
  id: sectionId,
  title,
  hint,
  aside,
  className,
  children,
}: {
  /** Para llegar a él, como hace el recorrido de la clase */
  id?: string | undefined;
  title: string;
  hint?: ReactNode;
  /** Algo breve a la derecha del título */
  aside?: ReactNode;
  className?: string | undefined;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      {...(sectionId ? { id: sectionId } : {})}
      aria-labelledby={id}
      className={cn(
        'flex min-w-0 flex-col gap-4 rounded-lg border border-line bg-surface p-4 sm:p-5',
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={id} className="m-0 text-lg font-bold text-heading">
            {title}
          </h2>
          {hint ? <p className="m-0 text-sm text-fg-muted">{hint}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
