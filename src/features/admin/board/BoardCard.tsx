// Tarjeta de la parte de arriba de Administración, con su círculo de tinte cielo e icono marino, su título en tinta y una línea abajo
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';

export function BoardCard({
  id,
  title,
  icon,
  line,
  lineTone = 'muted',
  lineLabel,
  actions,
  className,
  children,
}: {
  /** Para nombrar la tarjeta con su título */
  id: string;
  title: string;
  icon: ReactNode;
  line?: string | null;
  lineTone?: 'muted' | 'success' | 'danger' | 'warning';
  /** Lo que oye quien usa lector de pantalla, si la línea lleva flechas o signos */
  lineLabel?: string | undefined;
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'flex min-w-0 flex-col rounded-[1.6rem] border border-line bg-surface p-4 sm:p-5',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-xl font-bold text-heading [&_svg]:size-5"
        >
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 id={id} className="m-0 text-xl font-extrabold tracking-tight text-fg">
            {title}
          </h2>
          <p
            className={cn(
              'min-h-[1.1rem] text-sm',
              lineTone === 'muted' ? 'text-fg-muted' : 'font-semibold',
              lineTone === 'success' && 'text-success',
              lineTone === 'danger' && 'text-danger',
              lineTone === 'warning' && 'text-warning',
            )}
          >
            {lineLabel ? (
              <>
                <span aria-hidden>{line}</span>
                <span className="sr-only">{lineLabel}</span>
              </>
            ) : (
              line
            )}
          </p>
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
