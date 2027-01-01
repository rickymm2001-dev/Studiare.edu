// Marco de los paneles de Administración y del instructor. El menú va fijo a la izquierda y no se mueve al bajar por el
// contenido. Si es más alto que la ventana se desplaza por dentro. A la derecha cambia el apartado, cada uno con su
// dirección, sin recargar ni volver a pintar el menú. En el teléfono y la tableta angosta el menú es un cajón que se abre
// con el botón Menú. Lo pintan AdminArea e InstructorArea ya con su guarda de rol
import { ArrowLeft, Menu } from 'lucide-react';
import { lazy, Suspense, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Navigate, Outlet, useLocation } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { SideNavItem } from '@/app/layout/SideNavItem';
import { SideNavSlotContext } from '@/app/layout/sideNavSlot';
import { screenPath } from '@/app/screens';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { SideDrawer } from '@/ui/components/side-drawer';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import { LoadingState } from '@/ui/states/states';
import {
  activeSection,
  activeTab,
  redirectOf,
  SECTION_CARD,
  sectionIdOf,
  sectionPath,
  visibleGroups,
  type PanelGroup,
  type PanelSection,
} from './panelSections';
import { PanelPlaceContext } from './panelPlace';
import type { PanelStatus } from './panelStatus';

const text = panelFrameText;
const NO_LINES: Readonly<Record<string, PanelStatus | null>> = {};
// El pie va dentro del contenido y no debajo de todo, para que al llegar al final no empuje el menú
const AppFooter = lazy(async () => ({
  default: (await import('@/app/layout/AppFooter')).AppFooter,
}));

export function PanelFrame({
  base,
  label,
  name,
  groups,
  lines = NO_LINES,
  pending = {},
  keepVisited = false,
}: {
  /** La dirección del panel, que también es la de Inicio */
  base: string;
  /** El nombre del menú para quien usa lector de pantalla */
  label: string;
  /** El nombre corto del panel. Va sobre sus apartados, bajo la salida a la app */
  name?: string;
  groups: readonly PanelGroup[];
  /** Cómo va hoy cada apartado. Toma el lugar de la pista bajo su título en cuanto se sabe */
  lines?: Readonly<Record<string, PanelStatus | null>>;
  /** Cuánto espera a alguien en cada apartado, para su número en el menú */
  pending?: Readonly<Record<string, number>>;
  /** Deja puestos y escondidos los apartados ya abiertos, para no perder lo que se estaba escribiendo */
  keepVisited?: boolean;
}) {
  const { pathname, hash, search, state } = useLocation() as {
    pathname: string;
    hash: string;
    search: string;
    state: unknown;
  };
  const wide = useMediaQuery(DESKTOP_QUERY);
  const slot = useContext(SideNavSlotContext);
  const visible = useMemo(() => visibleGroups(groups), [groups]);
  const sections = useMemo(() => visible.flatMap((group) => group.sections), [visible]);
  const all = useMemo(() => groups.flatMap((group) => group.sections), [groups]);

  const id = sectionIdOf(base, pathname);
  const current = sections.find((section) => section.id === id);
  const active = activeSection(sections, id);
  const moved = redirectOf(base, { pathname, search, hash }, all, sections);

  // Cuántas veces se ha abierto cada uno. Mientras la dirección va de paso a otra no cuenta como visita
  const [visits, setVisits] = useState<Readonly<Record<string, number>>>({});
  const [shown, setShown] = useState<string | null>(null);
  if (moved === null && shown !== id) {
    setShown(id);
    if (current) setVisits((before) => ({ ...before, [id]: (before[id] ?? 0) + 1 }));
  }
  if (moved !== null) return <Navigate to={moved} state={state} replace />;

  // Con pestañas, cómo va la abierta lo dicen ellas a su lado (SectionTabs)
  const tab = current ? activeTab(current, search) : undefined;
  const silent = tab !== undefined || current?.quiet === true;
  const said = current && !silent ? (lines[current.id] ?? null) : null;
  const line = current?.alertOnly && !said?.alert ? null : said;
  const hint = silent || current?.alertOnly ? undefined : current?.hint;
  const mounted = sections.filter(
    (section) => (visits[section.id] ?? 0) > 0 && (keepVisited || section.id === id),
  );
  const menu = { base, label, name, groups: visible, active: active?.id, pending };

  return (
    <div
      data-panel-frame
      className={slot ? undefined : 'lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)]'}
    >
      {slot ? (
        // El menú lateral de la app deja el lugar para los apartados
        slot.node ? (
          createPortal(<PanelMenu {...menu} compact={slot.collapsed} />, slot.node)
        ) : null
      ) : wide ? (
        // Sin él, el panel lleva el suyo. La barra de arriba mide lo de topbar más su línea
        <aside className="sticky top-[calc(var(--spacing-topbar)+1px)] h-[calc(100dvh-var(--spacing-topbar)-1px)] self-start overflow-y-auto overscroll-contain bg-menu px-3 py-5 text-menu-fg">
          <PanelMenu {...menu} />
        </aside>
      ) : null}
      <div className="flex min-w-0 flex-col gap-6">
        {slot || wide ? null : (
          <MenuDrawer menu={menu} title={current ? null : (active?.title ?? label)} />
        )}
        {/* El tamaño de un renglón. Sin él, lo que no dice el suyo toma el del navegador y sale más grande que su título */}
        <div className="mx-auto flex w-full max-w-content flex-col gap-6 px-5 pb-6 text-base lg:px-8 lg:pt-6 lg:pb-10">
          {current ? (
            <ScreenHeader
              title={current.heading ?? current.title}
              {...(tab ? { documentTitle: tab.title } : {})}
            />
          ) : null}
          {(line ?? hint) ? (
            <p
              className={cn(
                'text-sm',
                !slot && '-mt-4',
                line?.alert ? 'font-semibold text-warning' : 'text-fg-muted',
              )}
            >
              {line?.status ?? hint}
            </p>
          ) : null}
          {mounted.map((section) => (
            <SectionBody
              key={section.id}
              section={section}
              visit={visits[section.id] ?? 0}
              hidden={section.id !== id}
              keepVisited={keepVisited}
              lines={lines}
            />
          ))}
          {/* Lo que no es un apartado, como la página de un curso */}
          <Outlet />
        </div>
        {/* Con el menú lateral no hay pie. Sus enlaces se abren desde el perfil */}
        {slot ? null : (
          <Suspense fallback={null}>
            <AppFooter />
          </Suspense>
        )}
      </div>
    </div>
  );
}

function SectionBody({
  section,
  visit,
  hidden,
  keepVisited,
  lines,
}: {
  section: PanelSection;
  visit: number;
  hidden: boolean;
  keepVisited: boolean;
  lines: Readonly<Record<string, PanelStatus | null>>;
}) {
  const title = section.screen ?? section.title;
  const nesting = useMemo(() => ({ title, visit, page: true }), [title, visit]);
  const place = useMemo(
    () => ({ section, visit, hidden, keepVisited, lines }),
    [section, visit, hidden, keepVisited, lines],
  );
  const body = (
    <Suspense fallback={<LoadingState />}>
      <section.Content />
    </Suspense>
  );
  return (
    <div
      data-panel-section={section.id}
      hidden={hidden}
      // Con pestañas, el recuadro lo lleva cada una
      className={section.bare || section.tabs ? 'flex flex-col gap-5' : SECTION_CARD}
    >
      <PanelPlaceContext value={place}>
        <CardNestingContext value={nesting}>{body}</CardNestingContext>
      </PanelPlaceContext>
    </div>
  );
}

interface MenuProps {
  base: string;
  label: string;
  name?: string | undefined;
  groups: readonly PanelGroup[];
  active: string | undefined;
  pending: Readonly<Record<string, number>>;
}

function PanelMenu({
  base,
  label,
  name,
  groups,
  active,
  pending,
  compact = false,
  onChoose,
}: MenuProps & {
  /** El menú lateral está abatido, solo con iconos */
  compact?: boolean;
  onChoose?: () => void;
}) {
  const root = useRef<HTMLElement>(null);
  // Un panel con muchos apartados se desplaza por dentro. El que está abierto siempre queda a la vista
  useEffect(() => {
    const here = root.current?.querySelector<HTMLElement>('[aria-current]');
    // jsdom no lo trae
    if (here && 'scrollIntoView' in here) here.scrollIntoView({ block: 'nearest' });
  }, [active]);
  const order = groups.flatMap((group) => group.sections.map((section) => section.id));
  return (
    <nav ref={root} aria-label={label} data-panel-menu className="flex flex-col gap-3">
      {/* La salida va primero y aparte. En el panel no salen las secciones del alumno */}
      <div className="border-b border-menu-line pb-3">
        <SideNavItem
          to={screenPath('home')}
          label={text.backToApp}
          icon={ArrowLeft}
          active={false}
          compact={compact}
          onChoose={onChoose}
        />
      </div>
      {name ? (
        // Abatido no cabe. La línea de arriba ya separa los apartados del panel
        <p
          aria-hidden
          data-side-title
          data-panel-name
          className="m-0 truncate px-3.5 text-xs font-bold text-menu-label"
        >
          {name}
        </p>
      ) : null}
      {groups.map((group) => {
        const list = (
          <ul
            aria-label={group.title ?? undefined}
            className="m-0 flex list-none flex-col gap-0.5 p-0"
          >
            {group.sections.map((section) => (
              <li key={section.id}>
                <SideNavItem
                  to={sectionPath(base, section.id)}
                  label={section.title}
                  icon={section.icon}
                  active={section.id === active}
                  count={pending[section.id] ?? 0}
                  compact={compact}
                  index={order.indexOf(section.id) + 1}
                  onChoose={onChoose}
                />
              </li>
            ))}
          </ul>
        );
        return group.title === null ? (
          <div key="inicio">{list}</div>
        ) : (
          <div key={group.title} className="flex flex-col gap-1">
            {/* El nombre del grupo ya lo lleva la lista. No es un encabezado, para no ir antes del título de la página */}
            <p aria-hidden className="relative m-0 px-3 text-xs font-bold text-menu-label">
              <span data-side-title className="block truncate">
                {group.title}
              </span>
              {/* Abatido, el nombre deja su lugar a una línea */}
              <span data-side-rule className="absolute inset-x-1 top-1/2 h-px bg-menu-line" />
            </p>
            {list}
          </div>
        );
      })}
    </nav>
  );
}

/**
 * El menú del teléfono. El botón se queda a la vista al bajar, salvo en una ventana de poca altura, como un teléfono
 * acostado, donde se iría con la mitad de lo que se lee
 */
function MenuDrawer({
  menu,
  title,
}: {
  menu: MenuProps;
  /** El apartado del que cuelga la página, como la de un curso. En un apartado no va, porque ya lo dice su título */
  title: string | null;
}) {
  const [open, setOpen] = useState(false);
  const chose = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <div className="top-14 z-10 flex items-center gap-3 border-b border-line bg-surface px-5 py-2 [@media(min-height:30rem)]:sticky">
      <Button
        ref={button}
        variant="secondary"
        size="sm"
        className="pointer-coarse:min-h-touch"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          chose.current = false;
          setOpen(true);
        }}
      >
        <Menu aria-hidden />
        {text.menu}
      </Button>
      {title === null ? null : (
        <span aria-hidden className="min-w-0 truncate text-sm font-semibold text-fg-muted">
          {title}
        </span>
      )}
      <SideDrawer
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        side="left"
        tone="menu"
        title={menu.label}
        icon={Menu}
        closeLabel={text.closeMenu}
        onCloseAutoFocus={(event) => {
          // Al elegir, el foco va al título de la página. Sin elegir regresa al botón
          event.preventDefault();
          const heading = document.querySelector<HTMLElement>('[data-panel-frame] h1');
          (chose.current && heading ? heading : button.current)?.focus();
        }}
      >
        {/* La misma entrada escalonada del menú de computadora */}
        <div data-entering data-menu-drawer>
          <PanelMenu
            {...menu}
            onChoose={() => {
              chose.current = true;
              setOpen(false);
            }}
          />
        </div>
      </SideDrawer>
    </div>
  );
}
