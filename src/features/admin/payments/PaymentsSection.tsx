// Un bloque de la pestaña Pagos. Su título con una nota y, a la derecha, lo que se puede hacer con él
import { useId, type ReactNode } from 'react';

export function PaymentsSection({
  title,
  hint,
  badge,
  actions,
  children,
}: {
  title: string;
  hint?: string | null;
  badge?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={id} className="m-0 text-lg font-bold text-heading">
              {title}
            </h2>
            {badge}
          </div>
          {hint ? <p className="m-0 max-w-prose text-sm text-fg-muted">{hint}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-end gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
