// La pila de tarjetas. Detrás de la tarjeta de enfrente asoman hasta dos orillas más, según cuántas falten, así se ve
// de un vistazo que quedan más y que la pila se acaba. Es solo dibujo, la cuenta va siempre escrita aparte. El espacio
// de abajo es fijo, para que nada se mueva cuando la pila se adelgaza
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';

const EDGE = 'absolute h-10 rounded-b-xl border border-line-strong/50 bg-cream';

export function CardPile({
  behind,
  children,
  className,
}: {
  /** Cuántas tarjetas quedan detrás de la de enfrente */
  behind: number;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('relative isolate pb-4', className)}>
      {behind >= 2 ? <span aria-hidden className={cn(EDGE, 'inset-x-6 bottom-0 -z-20')} /> : null}
      {behind >= 1 ? <span aria-hidden className={cn(EDGE, 'inset-x-3 bottom-2 -z-10')} /> : null}
      {children}
    </div>
  );
}
