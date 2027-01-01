// Lo que se consulta menos en Pagos. Cada acceso dice qué hay, cómo va y abre su cajón. Van en fila mientras quepan, sin
// borde propio, porque la pestaña ya es un recuadro
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';

export function AccessList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-t border-line pt-3">
      <ul
        aria-label={label}
        className="-mx-2 my-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-x-4 gap-y-1 p-0"
      >
        {children}
      </ul>
    </div>
  );
}

export function AccessRow({
  icon: Icon,
  title,
  note,
  onOpen,
}: {
  icon: LucideIcon;
  title: string;
  /** Cómo va, o qué hay adentro mientras no se sabe */
  note: string;
  onOpen: () => void;
}) {
  const id = useId();
  return (
    <li>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-note`}
        onClick={onOpen}
        className="press flex min-h-touch w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted"
      >
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-heading"
        >
          <Icon className="size-4.5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span id={`${id}-title`} className="font-semibold text-fg">
            {title}
          </span>
          <span id={`${id}-note`} className="text-sm text-fg-muted tabular-nums">
            {note}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
      </button>
    </li>
  );
}
