// Dock de abajo en el teléfono, con los mismos datos de navigation.ts. En el ENARM va en pizarra con la sección
// activa en una píldora cielo, como el diseño de D-150. En pregrado (nav.accountMenu) va claro, con borde arriba,
// íconos y texto en marino (--enarm-topbar-fg, que pasa 4.5 a 1 sobre la superficie, ver design.test.ts) y la misma
// píldora en la sección activa. Lleva las secciones marcadas para la barra y
// Más, que abre una hoja con las demás (4.28). En computadora no se ve, ahí el menú va en línea en la
// barra superior (TopNav.tsx).
import { CircleUserRound, Ellipsis, type LucideIcon } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { Link, useLocation } from 'react-router';
import { NAV_MENU_ANCHOR, navAnchorOfPath } from '@/features/tour/anchors';
import type { User } from '@/data/schemas/people';
import { t } from '@/i18n/core';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { cn } from '@/ui/cn';
import {
  accountSections,
  isAccountActive,
  isMoreActive,
  isNavItemActive,
  moreSections,
  phoneBarItems,
  type NavItem,
  type RoleNav,
} from '../navigation';
import { AccountSignOutButton, AccountSummary, AccountTourButton } from './AccountMenu';
import { MoreSheet } from './MoreSheet';
import { sectionsFor, useInviteWithoutCredits } from './useInviteWithoutCredits';

/** Para que el marco diga qué controla la navegación */
export const NAV_ID = 'menu-principal';

function itemClass(active: boolean, light: boolean) {
  return cn(
    'flex min-h-nav flex-col items-center justify-center gap-1 px-1 text-xs font-semibold',
    light
      ? 'text-topbar-fg hover:bg-muted'
      : cn('text-slate-muted hover:text-slate-fg', active && 'text-slate-fg'),
    light && 'short:gap-0',
    light && active && 'font-bold',
  );
}

function ItemIcon({
  icon: Icon,
  active,
  light,
}: {
  icon: LucideIcon;
  active: boolean;
  light: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex h-7 w-11 items-center justify-center rounded-full transition-colors [&_svg]:size-5',
        light && 'short:h-5 short:[&_svg]:size-4',
        active && 'bg-indicator text-white',
      )}
    >
      <Icon strokeWidth={2} />
    </span>
  );
}

function DockLink({ item, pathname, light }: { item: NavItem; pathname: string; light: boolean }) {
  const active = isNavItemActive(item, pathname);
  return (
    <Link
      to={item.path}
      aria-current={active ? 'page' : undefined}
      // El ancla del recorrido guiado (B15, 4.3)
      data-tour={navAnchorOfPath(item.path)}
      className={itemClass(active, light)}
    >
      <ItemIcon icon={item.icon} active={active} light={light} />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

export function BottomNav({ nav, user = null }: { nav: RoleNav; user?: User | null }) {
  const { pathname } = useLocation();
  // En pregrado el quinto lugar es Cuenta, con lo fijo y los grupos de rol, y no Más
  const account = nav.accountMenu === true;
  const withoutCredits = useInviteWithoutCredits(nav);
  const more = account ? sectionsFor(accountSections(nav), withoutCredits) : moreSections(nav);
  const items = phoneBarItems(nav);
  const columns = items.length + (more.length > 0 ? 1 : 0);
  const moreActive = account ? isAccountActive(nav, pathname) : isMoreActive(nav, pathname);
  const lastLabel = account ? shellNavText.account.title : t.navItems.more;
  return (
    <nav
      id={NAV_ID}
      // El valor le dice a sideNav.css que este se puede apretar cuando hay muy poca altura
      data-phone-dock={account ? 'light' : ''}
      data-tour={account ? NAV_MENU_ANCHOR : undefined}
      aria-label={t.nav.label}
      // El cristal toma como superficie la misma que la barra de arriba, pizarra en el ENARM y clara en pregrado
      className={cn(
        'glass fixed inset-x-0 bottom-0 z-20 pb-[env(safe-area-inset-bottom)] shadow-nav lg:hidden',
        account
          ? 'border-t border-line text-topbar-fg'
          : '[--enarm-surface:var(--enarm-slate)] text-slate-fg',
      )}
    >
      <ul
        className={cn('grid px-1.5 pt-1', account && 'short:pt-0')}
        style={{ gridTemplateColumns: `repeat(${String(columns)}, minmax(0, 1fr))` }}
      >
        {items.map((item) => (
          <li key={item.path}>
            <DockLink item={item} pathname={pathname} light={account} />
          </li>
        ))}
        {more.length > 0 ? (
          <li>
            <MoreSheet
              sections={more}
              active={moreActive}
              placement="phone"
              title={account ? shellNavText.account.title : undefined}
              header={
                account && user ? <AccountSummary user={user} className="px-3 pb-1" /> : undefined
              }
              footer={
                account ? (
                  <>
                    {/* Los dos cierran la hoja antes de empezar. Si no, al salir se queda abierta y sin nombre */}
                    <Dialog.Close asChild>
                      <AccountTourButton />
                    </Dialog.Close>
                    <Dialog.Close asChild>
                      <AccountSignOutButton />
                    </Dialog.Close>
                  </>
                ) : undefined
              }
              triggerClassName={cn(itemClass(moreActive, account), 'w-full')}
              trigger={
                <>
                  <ItemIcon
                    icon={account ? CircleUserRound : Ellipsis}
                    active={moreActive}
                    light={account}
                  />
                  <span className="truncate">{lastLabel}</span>
                </>
              }
            />
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
