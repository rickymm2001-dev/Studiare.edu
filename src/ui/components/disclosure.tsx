import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '../cn';

/**
 * Sección plegable con details y summary nativos (D-078). Muestra un título y un resumen de lo que
 * contiene, para que las opciones que se cambian poco no empujen hacia abajo lo importante
 */
export function Disclosure({
  title,
  summary,
  children,
  defaultOpen = false,
  lazy = false,
  variant = 'box',
  className,
  summaryClassName,
  bodyClassName,
}: {
  title: ReactNode;
  /** Resumen corto a la derecha del título, por ejemplo cuántos temas están marcados */
  summary?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  /** true arma el contenido hasta que se abre por primera vez, para no leer del servidor lo que nadie ha pedido */
  lazy?: boolean;
  /** row va sin caja, para una lista dentro de una tarjeta, y en el teléfono su resumen toma dos líneas */
  variant?: 'box' | 'row';
  className?: string;
  /** Para el renglón que se toca, por ejemplo sin relleno a los lados dentro de una tarjeta */
  summaryClassName?: string;
  bodyClassName?: string;
}) {
  // Solo cuenta al montar. Después el alumno abre y cierra, y React no vuelve a tocar el atributo
  const [initialOpen] = useState(defaultOpen);
  const [opened, setOpened] = useState(defaultOpen);
  const row = variant === 'row';
  return (
    <details
      className={cn('group', row ? null : 'rounded-lg border border-line bg-surface', className)}
      open={initialOpen}
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary
        className={cn(
          'flex min-h-touch cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 hover:bg-muted [&::-webkit-details-marker]:hidden',
          row && 'rounded-md px-1',
          summaryClassName,
        )}
      >
        <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-2">
          <span className={cn('font-semibold', row && 'text-base')}>{title}</span>
          {summary ? (
            <span
              className={cn(
                'text-sm text-fg-muted sm:ml-auto',
                row ? 'max-sm:line-clamp-2 sm:truncate' : 'truncate',
              )}
            >
              {summary}
            </span>
          ) : null}
        </span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-180"
        />
      </summary>
      <div
        className={cn(
          'flex flex-col gap-3',
          row ? 'px-1 pt-1 pb-3' : 'border-t border-line p-3',
          bodyClassName,
        )}
      >
        {lazy && !opened ? null : children}
      </div>
    </details>
  );
}
