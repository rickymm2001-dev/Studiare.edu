// El menú lateral de pregrado en computadora, uno solo para todos los perfiles con sesión. Toma el lugar de la barra de
// arriba y junta todo lo que ella tenía. De arriba abajo van el logotipo, el buscador, las secciones del rol, los
// apartados del panel abierto (sideNavSlot.ts) y, fijos abajo, el carrito, el Pomodoro, el tema y Cuenta. Se abate a solo
// iconos y la preferencia se guarda en el dispositivo. El movimiento y las medidas viven en sideNav.css
import { PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import markDarkUrl from '@/assets/brand/studiare-isotipo-dark.png?no-inline';
import markUrl from '@/assets/brand/studiare-isotipo.png?no-inline';
import lettersDarkUrl from '@/assets/brand/studiare-letras-dark.png?no-inline';
import lettersUrl from '@/assets/brand/studiare-letras.png?no-inline';
import type { User } from '@/data/schemas/people';
import { navAnchorOfPath } from '@/features/tour/anchors';
import { t } from '@/i18n/core';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { isNavItemActive, type RoleNav } from '../navigation';
import { usePreferences } from '../preferences';
import { screenPath } from '../screens';
import { AccountMenu } from './AccountMenu';
import { CartBadgeSlot } from './CartBadgeSlot';
import { SideNavItem } from './SideNavItem';
import { ThemeToggle } from './ThemeToggle';
import './sideNav.css';

export const SIDE_NAV_ID = 'menu-lateral';

/** Lo que dura la entrada completa. Después se quita su marca, para que nada de lo que llega luego se anime */
const ENTRANCE_MS = 500;
/** La entrada va una vez por carga de la página, no cada vez que el menú se vuelve a montar */
let entrancePlayed = false;

export function SideNav({
  nav,
  home,
  user,
  slotRef,
  extra,
}: {
  nav: RoleNav;
  /** El inicio del rol, a donde lleva el logotipo */
  home: string;
  user: User | null;
  /** Recibe el lugar donde el panel abierto pone sus apartados */
  slotRef: (node: HTMLElement | null) => void;
  /** El Pomodoro, que se baja aparte */
  extra?: ReactNode;
}) {
  const { pathname } = useLocation();
  const collapsed = usePreferences((state) => state.navCollapsed);
  const setCollapsed = usePreferences((state) => state.setNavCollapsed);
  const [entering, setEntering] = useState(() => !entrancePlayed);
  useEffect(() => {
    entrancePlayed = true;
    const timer = window.setTimeout(() => {
      setEntering(false);
    }, ENTRANCE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);
  const text = shellNavText.side;
  const toggleLabel = collapsed ? text.expand : text.collapse;
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <header
      data-side-nav
      data-collapsed={collapsed || undefined}
      data-entering={entering || undefined}
      className="sticky top-0 z-30 flex h-dvh shrink-0 flex-col self-start border-r border-line bg-surface text-topbar-fg print:hidden"
    >
      <div className="flex h-16 shrink-0 items-center overflow-hidden pr-5 pl-[1.39rem]">
        <Link to={home} className="flex shrink-0 rounded-sm">
          <span data-side-mark className="shrink-0">
            <img
              src={markUrl}
              alt={t.app.logoAlt}
              width={63}
              height={64}
              className="h-7 w-auto max-w-none dark:hidden"
            />
            <img
              src={markDarkUrl}
              alt={t.app.logoAlt}
              width={63}
              height={64}
              className="hidden h-7 w-auto max-w-none dark:block"
            />
          </span>
          <span data-side-letters className="shrink-0">
            <img
              src={lettersUrl}
              alt=""
              width={234}
              height={64}
              className="h-7 w-auto max-w-none dark:hidden"
            />
            <img
              src={lettersDarkUrl}
              alt=""
              width={234}
              height={64}
              className="hidden h-7 w-auto max-w-none dark:block"
            />
          </span>
        </Link>
      </div>
      {/* Va montado en la orilla para quedar a la mano en los dos anchos sin mover lo de abajo */}
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-controls={SIDE_NAV_ID}
        aria-label={toggleLabel}
        title={toggleLabel}
        onClick={() => {
          setCollapsed(!collapsed);
        }}
        className="absolute top-[1.125rem] -right-3.5 z-10 grid size-7 place-items-center rounded-full border border-line bg-surface text-topbar-fg shadow-card hover:bg-muted"
      >
        <ToggleIcon aria-hidden className="size-4" />
      </button>
      <SideSearch collapsed={collapsed} />
      <div
        id={SIDE_NAV_ID}
        data-side-scroll
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-x-hidden overflow-y-auto overscroll-contain px-3 py-3"
      >
        <nav aria-label={t.nav.label} data-side-main>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {nav.main.map((item, index) => (
              <li key={item.path}>
                <SideNavItem
                  to={item.path}
                  label={item.label}
                  icon={item.icon}
                  active={isNavItemActive(item, pathname)}
                  compact={collapsed}
                  index={index}
                  anchor={navAnchorOfPath(item.path)}
                />
              </li>
            ))}
          </ul>
        </nav>
        <div ref={slotRef} data-side-slot className="empty:hidden" />
      </div>
      <div
        data-side-foot
        className="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-2 border-t border-line p-3"
      >
        <SideTool>
          <ThemeToggle tone="light" />
        </SideTool>
        <SideTool>
          <CartBadgeSlot />
        </SideTool>
        <SideTool>{extra}</SideTool>
        {user ? <AccountMenu nav={nav} user={user} placement="side" /> : null}
      </div>
    </header>
  );
}

/** Cada botón de abajo ocupa al menos el ancho del menú abatido, así que al abatirlo quedan uno sobre otro */
function SideTool({ children }: { children: ReactNode }) {
  return <div className="flex min-w-[2.9rem] justify-center empty:hidden">{children}</div>;
}

/** El buscador de siempre, que lleva a Buscar tarjetas. Abatido es un botón con la lupa que abre esa pantalla */
function SideSearch({ collapsed }: { collapsed: boolean }) {
  const navigate = useNavigate();
  return (
    <form
      role="search"
      className="relative mx-3 flex h-10 shrink-0 items-center gap-2 overflow-hidden rounded-full bg-muted pr-3 pl-4"
      onSubmit={(event) => {
        event.preventDefault();
        const query = new FormData(event.currentTarget).get('q');
        const q = typeof query === 'string' ? query.trim() : '';
        void navigate(
          q ? `${screenPath('explore')}?q=${encodeURIComponent(q)}` : screenPath('explore'),
        );
      }}
    >
      <Search aria-hidden className="size-4 shrink-0 text-fg-muted" />
      {/* Abatido no se puede escribir en él y tampoco cuenta lo que haya quedado escrito */}
      <input
        type="search"
        name="q"
        disabled={collapsed}
        aria-hidden={collapsed || undefined}
        aria-label={t.nav.search}
        placeholder={t.nav.searchPlaceholder}
        data-side-text
        className="min-h-10 min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-muted"
      />
      {collapsed ? (
        <button
          type="submit"
          aria-label={t.nav.search}
          title={t.nav.search}
          className="absolute inset-0 rounded-full -outline-offset-2 hover:bg-fg/5"
        />
      ) : null}
    </form>
  );
}
