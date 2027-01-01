// Un bloque de la pestaña Pagos. Su título con una nota en la misma línea si cabe y, a la derecha, lo que se puede hacer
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
        <div className="flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-x-3 gap-y-0.5">
          <h2 id={id} className="m-0 text-lg font-bold text-heading">
            {title}
          </h2>
          {badge}
          {hint ? <p className="m-0 max-w-prose text-sm text-fg-muted">{hint}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-end gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
