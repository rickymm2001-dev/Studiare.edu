// La barra del título de cada vista en pregrado, en computadora y con sesión (láminas 4 a 8 del rediseño del 28 de
// diciembre de 2026). A la izquierda el nombre de la vista y sus botones, que pone cada pantalla por la ranura
// (viewBarSlot.ts), y a la derecha el carrito, el Pomodoro y el perfil, con su menú de Cuenta. Va dentro del contenido,
// para que el salto al contenido y el foco del título al navegar sigan igual. No se queda fija al bajar
import { useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router';
import type { User } from '@/data/schemas/people';
import { cn } from '@/ui/cn';
import { isNavItemActive, type RoleNav } from '../navigation';
import { AccountMenu } from './AccountMenu';
import { CartBadgeSlot } from './CartBadgeSlot';
import { ViewBarSlotContext } from './viewBarSlot';

/** El nombre de la sección abierta, para la vista que no pone su título en la barra, como una entrada del blog */
function sectionLabel(nav: RoleNav, pathname: string): string | undefined {
  const items = [...nav.main, ...nav.pinned, ...nav.groups.flatMap((group) => group.items)];
  return items.find((item) => isNavItemActive(item, pathname))?.label;
}

export function ViewBar({
  nav,
  user,
  slotRef,
  extra,
}: {
  nav: RoleNav;
  user: User | null;
  /** Recibe el lugar donde cada pantalla pone su título */
  slotRef: (node: HTMLElement | null) => void;
  /** El Pomodoro, que se baja aparte */
  extra?: ReactNode;
}) {
  const label = sectionLabel(nav, useLocation().pathname);
  return (
    <div data-view-bar className="border-b border-line print:border-0">
      <div className="mx-auto flex min-h-view-bar w-full max-w-content items-center gap-4 px-8 py-3">
        <div ref={slotRef} data-view-title className="min-w-0 flex-1 empty:hidden" />
        {/* Solo se ve si la pantalla no puso el suyo. El lector de pantalla ya lee el título de la pantalla */}
        {label ? (
          <p aria-hidden data-view-fallback className="screen-title m-0 min-w-0 flex-1 truncate">
            {label}
          </p>
        ) : null}
        <div className="ml-auto flex shrink-0 items-center gap-2 print:hidden">
          <CartBadgeSlot />
          {extra}
          {user ? <AccountMenu nav={nav} user={user} named /> : null}
        </div>
      </div>
    </div>
  );
}

/**
 * Pone algo en el lugar del título de la barra, o lo deja donde está si no hay barra. Es para las pantallas que llevan su
 * propio encabezado y no usan ScreenHeader
 */
export function InViewBar({ children }: { children: ReactNode }) {
  const slot = useContext(ViewBarSlotContext);
  if (!slot) return children;
  return slot.node ? createPortal(children, slot.node) : null;
}

/** Un nombre en la barra que no es el título de la pantalla, como en el perfil del instructor. Sin barra no se pinta */
export function ViewBarLabel({ children, className }: { children: ReactNode; className?: string }) {
  const slot = useContext(ViewBarSlotContext);
  if (!slot?.node) return null;
  return createPortal(<p className={cn('screen-title m-0', className)}>{children}</p>, slot.node);
}
