// Un renglón del menú lateral. Lo usan las secciones del alumno y los apartados de los paneles, también dentro del cajón
// del teléfono. Abatido se queda solo el icono, y el nombre pasa a aria-label y title. El estado activo es un tinte suave
// con el texto marino en negritas y una barra a la izquierda (sideNav.css)
import type { LucideIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { cn } from '@/ui/cn';

/** Desde el décimo renglón todos entran juntos, para que la entrada no se alargue */
const MAX_STAGGER = 10;

export function SideNavItem({
  to,
  label,
  icon: Icon,
  active,
  count = 0,
  compact = false,
  index = 0,
  anchor,
  onChoose,
}: {
  to: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  /** Cuánto espera a alguien aquí. Abatido se ve como un punto */
  count?: number;
  /** Menú abatido */
  compact?: boolean;
  /** Su lugar en la entrada escalonada */
  index?: number;
  /** El ancla del recorrido guiado */
  anchor?: string | undefined;
  onChoose?: (() => void) | undefined;
}) {
  const name = count > 0 ? `${label} ${panelFrameText.pending(count)}` : label;
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      aria-label={compact ? name : undefined}
      title={compact ? name : undefined}
      data-tour={anchor}
      data-side-item
      onClick={onChoose}
      style={{ '--i': Math.min(index, MAX_STAGGER) } as CSSProperties}
      className={cn(
        'relative flex min-h-touch items-center gap-3 overflow-hidden rounded-md py-2 pr-3 pl-3.5 text-sm leading-snug',
        active
          ? 'bg-primary-soft font-bold text-topbar-fg before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-topbar-fg'
          : 'font-semibold text-fg hover:bg-muted',
      )}
    >
      <span className="relative shrink-0">
        <Icon
          aria-hidden
          strokeWidth={2}
          className={cn('size-5', active ? 'text-topbar-fg' : 'text-fg-muted')}
        />
        {count > 0 ? <span aria-hidden data-side-dot /> : null}
      </span>
      <span data-side-text className="flex min-w-0 flex-1 items-center gap-2">
        <span className="min-w-0 flex-1">{label}</span>{' '}
        {count > 0 ? (
          <span className="grid min-h-6 min-w-6 shrink-0 place-items-center rounded-full bg-warning-soft px-1.5 text-xs font-bold text-warning tabular-nums">
            <span aria-hidden>{count}</span>
            <span className="sr-only">{panelFrameText.pending(count)}</span>
          </span>
        ) : null}
      </span>
    </Link>
  );
}
