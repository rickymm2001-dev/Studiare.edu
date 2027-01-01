// La columna de la izquierda. Lo de hoy y, debajo, la hoja del mazo o de la tarjeta que se abrió. En computadora se queda a la
// vista al recorrer una lista larga y, si no cabe en la ventana, se recorre sola
import type { ReactNode } from 'react';

export function SideColumn({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--spacing-topbar)+1.25rem)] lg:-m-1 lg:max-h-[calc(100dvh-var(--spacing-topbar)-2rem)] lg:overflow-y-auto lg:p-1">
      {children}
    </div>
  );
}
