// Lo que se consulta menos en Pagos. Cada renglón dice qué hay, cómo va y abre su cajón. Van separados por líneas y no en
// tarjetas, porque la pestaña ya es un recuadro
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';

export function AccessList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul
      aria-label={label}
      className="m-0 flex list-none flex-col divide-y divide-line border-t border-line p-0"
    >
      {children}
    </ul>
  );
}

export function AccessRow({
  icon: Icon,
  title,
  hint,
  value,
  onOpen,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  /** Cómo va, a la derecha. Sin el dato no sale nada */
  value?: string | null;
  onOpen: () => void;
}) {
  const id = useId();
  return (
    <li>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-hint ${id}-value`}
        onClick={onOpen}
        className="press flex min-h-touch w-full items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-muted"
      >
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-heading"
        >
          <Icon className="size-4.5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-x-4 sm:flex-row sm:items-center">
          <span className="flex min-w-0 flex-1 flex-col">
            <span id={`${id}-title`} className="font-semibold text-fg">
              {title}
            </span>
            <span id={`${id}-hint`} className="text-sm text-fg-muted">
              {hint}
            </span>
          </span>
          <span
            id={`${id}-value`}
            className="text-sm font-semibold text-fg tabular-nums empty:hidden sm:max-w-[45%] sm:text-right"
          >
            {value}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
      </button>
    </li>
  );
}
