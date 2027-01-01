// La pila de tarjetas. Detrás de la tarjeta de enfrente asoma otra mientras queden más, igual que en la sesión
// (session/SessionCard.tsx). Es solo dibujo, la cuenta va siempre escrita aparte. El espacio
// de abajo es fijo, para que nada se mueva cuando la pila se acaba
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';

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
    <div className={cn('relative isolate pb-2.5', className)}>
      {behind > 0 ? (
        <span
          aria-hidden
          className="absolute inset-x-4.5 bottom-0 -z-10 h-15 rounded-xl border border-line bg-muted"
        />
      ) : null}
      {children}
    </div>
  );
}
