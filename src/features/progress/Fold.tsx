// Un renglón que se abre, sin marco, para lo que no hace falta leer cada vez. Va dentro de una tarjeta, donde un
// Disclosure pondría otra caja
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

export function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group min-w-0 open:basis-full">
      <summary className="inline-flex min-h-touch cursor-pointer list-none items-center gap-1 rounded-sm text-sm font-semibold text-primary-ink hover:underline lg:min-h-9 [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="flex flex-col gap-2 pt-1 text-sm text-fg-muted">{children}</div>
    </details>
  );
}
