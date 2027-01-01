// El nombre de un renglón que se abre para ver más. Lo que abre va debajo, en el detalle de la tabla
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';

export function RowToggle({
  open,
  onToggle,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="inline-flex min-h-touch items-center gap-2 rounded-md text-left font-semibold text-fg hover:text-primary-ink sm:min-h-8"
    >
      <ChevronRight
        aria-hidden
        className={cn('size-4 shrink-0 text-fg-muted transition-transform', open && 'rotate-90')}
      />
      {children}
    </button>
  );
}
