// Un bloque de la pestaña Pagos. Su título con una nota en la misma línea si cabe y, a la derecha, lo que se puede hacer
import { useId, type ReactNode } from 'react';
import { cn } from '@/ui/cn';

export function PaymentsSection({
  title,
  hint,
  badge,
  actions,
  besideSwitch = false,
  children,
}: {
  title: string;
  hint?: string | null;
  badge?: ReactNode;
  actions?: ReactNode;
  /** Su título va en la línea del selector de PaymentsTab, así que le deja el lugar a la derecha */
  besideSwitch?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div
        className={cn(
          'flex min-h-touch flex-wrap items-center justify-between gap-x-6 gap-y-2',
          besideSwitch && 'sm:pr-60',
        )}
      >
        <div className="flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-x-3 gap-y-0.5">
          <h2 id={id} className="m-0 text-lg font-bold text-heading">
            {title}
          </h2>
          {badge}
          {hint ? <p className="m-0 max-w-prose text-sm text-fg-muted">{hint}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
