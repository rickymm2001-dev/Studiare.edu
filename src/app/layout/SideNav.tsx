// El menú lateral de pregrado en computadora, uno solo para todos los perfiles con sesión. Toma el lugar de la barra de
// arriba junto con la barra del título (ViewBar.tsx), que lleva el buscador, el tema, el carrito, el Pomodoro y el perfil.
// Va en azul para los tres roles. De arriba abajo van el logotipo, las secciones del rol, los apartados del panel abierto
// (sideNavSlot.ts) y, fija abajo, la entrada para invitar, solo para el alumno. Se abate a solo iconos y la preferencia se guarda en el
// dispositivo. El movimiento y las medidas viven en sideNav.css
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import markUrl from '@/assets/brand/studiare-isotipo-dark.png?no-inline';
import lettersUrl from '@/assets/brand/studiare-letras-dark.png?no-inline';
import { isFeatureEnabled } from '@/config/featureFlags';
import { getCloud } from '@/data/cloud/client';
import { navAnchorOfPath } from '@/features/tour/anchors';
import { t } from '@/i18n/core';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { useCloud } from '../cloudState';
import { isNavItemActive, type RoleNav } from '../navigation';
import { usePreferences } from '../preferences';
import { SideNavItem } from './SideNavItem';
import './sideNav.css';

export const SIDE_NAV_ID = 'menu-lateral';

/** Lo que dura la entrada completa. Después se quita su marca, para que nada de lo que llega luego se anime */
const ENTRANCE_MS = 500;
/** La entrada va una vez por carga de la página, no cada vez que el menú se vuelve a montar */
let entrancePlayed = false;

/** Lo último que se supo de una cuenta, para no volver a pedirlo cada vez que el menú se monta */
let checkedPromoter: { accountId: string; active: boolean } | null = null;

/**
 * Si la cuenta es un promotor vigente, que por invitar gana comisión y no créditos. Falso mientras se sabe y si la lectura
 * falla. my_commissions valida con zod, así que llega por demanda para no pesar al arrancar
 */
function useActivePromoter(enabled: boolean): boolean {
  const accountId = useCloud(({ state }) =>
    state.status === 'linked' ? state.identity.authId : null,
  );
  const [checked, setChecked] = useState(checkedPromoter);
  useEffect(() => {
    if (!enabled || accountId === null || checkedPromoter?.accountId === accountId) return;
    const cloud = getCloud();
    if (!cloud) return;
    let stopped = false;
    import('@/data/attribution/myCommissions')
      .then(({ fetchMyCommissions }) => fetchMyCommissions(cloud, 1))
      .then((reply) => {
        if (stopped || reply === null) return;
        checkedPromoter = { accountId, active: reply.promoter && reply.active };
        setChecked(checkedPromoter);
      })
      // Sin red el menú se queda como estaba y se pregunta la próxima vez
      .catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, [enabled, accountId]);
  return enabled && checked?.accountId === accountId && checked.active;
}

export function SideNav({
  nav,
  home,
  slotRef,
}: {
  nav: RoleNav;
  /** El inicio del rol, a donde lleva el logotipo */
  home: string;
  /** Recibe el lugar donde el panel abierto pone sus apartados */
  slotRef: (node: HTMLElement | null) => void;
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
  // Solo sale con la bandera de Invitar, que ya filtró lo fijo del menú, y solo para el alumno, que es quien no trae el
  // grupo de ningún panel. Administración e instructor tienen Invitar en su menú de Cuenta
  const invite =
    nav.groups.length === 0
      ? nav.pinned.find((item) => item.path === shellNavText.paths.invite)
      : undefined;
  const rewards = isFeatureEnabled('referralRewards');
  const promoter = useActivePromoter(invite !== undefined && rewards);
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <header
      data-side-nav
      data-collapsed={collapsed || undefined}
      data-entering={entering || undefined}
      className="sticky top-0 z-30 flex h-dvh shrink-0 flex-col self-start bg-menu text-menu-fg print:hidden"
    >
      <div className="flex h-view-bar shrink-0 items-center overflow-hidden pr-5 pl-[1.39rem]">
        <Link to={home} className="flex shrink-0 rounded-sm">
          <span data-side-mark className="shrink-0">
            {/* Sobre el azul va siempre la versión de letras blancas, en claro y en oscuro */}
            <img
              src={markUrl}
              alt={t.app.logoAlt}
              width={63}
              height={64}
              className="h-7 w-auto max-w-none"
            />
          </span>
          <span data-side-letters className="shrink-0">
            <img
              src={lettersUrl}
              alt=""
              width={234}
              height={64}
              className="h-7 w-auto max-w-none"
            />
          </span>
        </Link>
      </div>
      {/* Va montado en la orilla para quedar a la mano en los dos anchos sin mover lo de abajo. Media pieza cae en el
          lienzo, donde el celeste del menú no se ve, así que su anillo va por dentro y en el color de siempre */}
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-controls={SIDE_NAV_ID}
        aria-label={toggleLabel}
        title={toggleLabel}
        onClick={() => {
          setCollapsed(!collapsed);
        }}
        className="absolute top-[calc(var(--spacing-view-bar)/2-0.875rem)] -right-3.5 z-10 grid size-7 place-items-center rounded-full border border-line bg-surface text-topbar-fg shadow-card -outline-offset-4 hover:bg-muted focus-visible:outline-focus!"
      >
        <ToggleIcon aria-hidden className="size-4" />
      </button>
      <div
        id={SIDE_NAV_ID}
        data-side-scroll
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-x-hidden overflow-y-auto overscroll-contain px-3 py-3"
      >
        <nav aria-label={t.nav.label} data-side-main>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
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
      {invite ? (
        <div data-side-foot className="shrink-0 border-t border-menu-line p-3">
          <SideNavItem
            to={invite.path}
            label={rewards && !promoter ? text.inviteRewards : text.invite}
            icon={invite.icon}
            active={isNavItemActive(invite, pathname)}
            compact={collapsed}
            index={nav.main.length}
            highlight
          />
        </div>
      ) : null}
    </header>
  );
}
