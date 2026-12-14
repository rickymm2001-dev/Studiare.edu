// Menú en línea de la barra superior de computadora (D-150). Las primeras secciones van como enlaces
// con el subrayado cielo en la activa, como la barra de la portada, y las demás, los grupos de
// administración y Configuración se abren desde Más. En el teléfono no se ve, ahí va el dock de abajo
// (BottomNav.tsx).
import { ChevronDown } from 'lucide-react';
import { useLocation } from 'react-router';
import { Link } from 'react-router';
import { navAnchorOfPath } from '@/features/tour/anchors';
import { t } from '@/i18n/core';
import { cn } from '@/ui/cn';
import {
  isNavItemActive,
  isTopMoreActive,
  topBarItems,
  topMoreSections,
  type RoleNav,
} from '../navigation';
import { MoreSheet } from './MoreSheet';

export const TOP_NAV_ID = 'menu-superior';

/** La barra pizarra del ENARM */
const slateLink =
  'inline-flex min-h-touch items-center whitespace-nowrap border-b-2 border-transparent px-0.5 text-sm text-slate-fg transition-colors hover:border-indicator';

/** La barra clara de pregrado, con enlaces marino y el activo subrayado */
const lightLink =
  'inline-flex min-h-touch items-center whitespace-nowrap border-b-2 border-transparent px-0.5 text-sm font-medium text-topbar-fg transition-colors hover:border-line-strong';

export function TopNav({ nav }: { nav: RoleNav }) {
  const { pathname } = useLocation();
  // En pregrado no hay Más. Las secciones de Cuenta viven en su menú, a la derecha de la barra
  const light = nav.accountMenu === true;
  const link = light ? lightLink : slateLink;
  const activeClass = light ? 'border-topbar-fg font-semibold' : 'border-indicator font-semibold';
  const more = light ? [] : topMoreSections(nav);
  const moreActive = isTopMoreActive(nav, pathname);
  return (
    <nav
      id={TOP_NAV_ID}
      aria-label={t.nav.label}
      className={cn(
        'hidden items-center lg:flex',
        // En pregrado los enlaces se reparten parejo entre el buscador y los botones de la derecha, como en la barra
        // de las láminas del rediseño (14 de diciembre de 2026). En el ENARM van juntos a la derecha
        light ? 'min-w-0 flex-1 justify-evenly lg:-mx-4' : 'ml-auto gap-5 xl:gap-6',
      )}
    >
      {topBarItems(nav).map((item) => {
        const active = isNavItemActive(item, pathname);
        return (
          <Link
            key={item.path}
            to={item.path}
            aria-current={active ? 'page' : undefined}
            data-tour={navAnchorOfPath(item.path)}
            className={cn(link, active && activeClass)}
          >
            {item.label}
          </Link>
        );
      })}
      {more.length > 0 ? (
        <MoreSheet
          sections={more}
          active={moreActive}
          placement="desk"
          triggerClassName={cn(link, 'gap-1', moreActive && activeClass)}
          trigger={
            <>
              {t.navItems.more}
              <ChevronDown aria-hidden className="size-4" />
            </>
          }
        />
      ) : null}
    </nav>
  );
}
