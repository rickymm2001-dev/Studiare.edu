// Un renglón del menú lateral. Lo usan las secciones del alumno y los apartados de los paneles, también dentro del cajón
// del teléfono. Abatido se queda solo el icono, y el nombre pasa a aria-label y title. Siempre va sobre el azul del menú, el
// mismo para los tres roles. El abierto es una píldora blanca con el texto y el icono en marino y en negritas
import type { LucideIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { cn } from '@/ui/cn';

/** Desde el décimo renglón todos entran juntos, para que la entrada no se alargue */
const MAX_STAGGER = 10;

// El blanco del menú es el relleno del renglón abierto en claro y su texto en oscuro
export function SideNavItem({
  to,
  label,
  icon: Icon,
  active,
  count = 0,
  compact = false,
  index = 0,
  anchor,
  highlight = false,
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
  /** Resalta con un fondo propio y el icono en celeste, como la entrada para invitar */
  highlight?: boolean;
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
        'relative flex min-h-touch items-center gap-3 overflow-hidden rounded-full py-2 pr-3 pl-3.5 text-[0.8125rem] leading-snug',
        active
          ? // Su anillo va blanco y por fuera. El celeste del menú no se distingue del relleno del renglón abierto. Lleva !
            // porque sideNav.css, que pinta el celeste, va fuera de capas
            'bg-menu-active font-bold text-menu-active-fg outline-offset-2 focus-visible:outline-white!'
          : 'font-semibold text-menu-fg hover:bg-menu-hover hover:text-menu-active dark:hover:text-menu-active-fg',
        highlight &&
          !active &&
          'bg-menu-hover text-menu-active dark:text-menu-active-fg [&_svg]:text-menu-badge',
      )}
    >
      <span className="relative shrink-0">
        <Icon aria-hidden strokeWidth={2} className="size-5" />
        {count > 0 ? <span aria-hidden data-side-dot /> : null}
      </span>
      <span data-side-text className="flex min-w-0 flex-1 items-center gap-2">
        <span className="min-w-0 flex-1">{label}</span>{' '}
        {count > 0 ? (
          <span className="grid min-h-6 min-w-6 shrink-0 place-items-center rounded-full bg-menu-badge px-1.5 text-xs font-bold text-menu-badge-fg tabular-nums">
            <span aria-hidden>{count}</span>
            <span className="sr-only">{panelFrameText.pending(count)}</span>
          </span>
        ) : null}
      </span>
    </Link>
  );
}
