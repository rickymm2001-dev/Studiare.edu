// Marco de los paneles de Administración y del instructor. El menú va fijo a la izquierda y no se mueve al bajar por el
// contenido. Si es más alto que la ventana se desplaza por dentro. A la derecha cambia el apartado, cada uno con su
// dirección, sin recargar ni volver a pintar el menú. En el teléfono y la tableta angosta el menú es un cajón que se abre
// con el botón Menú. Lo pintan AdminArea e InstructorArea ya con su guarda de rol
import { Menu } from 'lucide-react';
import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { SideDrawer } from '@/ui/components/side-drawer';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import { LoadingState } from '@/ui/states/states';
import {
  activeSection,
  redirectOf,
  sectionIdOf,
  sectionPath,
  visibleGroups,
  type PanelGroup,
  type PanelSection,
} from './panelSections';
import type { PanelStatus } from './panelStatus';

const text = panelFrameText;
// El pie va dentro del contenido y no debajo de todo, para que al llegar al final no empuje el menú
const AppFooter = lazy(async () => ({
  default: (await import('@/app/layout/AppFooter')).AppFooter,
}));

export function PanelFrame({
  base,
  label,
  groups,
  lines = {},
  pending = {},
  keepVisited = false,
}: {
  /** La dirección del panel, que también es la de Inicio */
  base: string;
  /** El nombre del menú para quien usa lector de pantalla */
  label: string;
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
  const visible = useMemo(() => visibleGroups(groups), [groups]);
  const sections = useMemo(() => visible.flatMap((group) => group.sections), [visible]);
  const all = useMemo(() => groups.flatMap((group) => group.sections), [groups]);

  const id = sectionIdOf(base, pathname);
  const current = sections.find((section) => section.id === id);
  const active = activeSection(sections, id);
  const moved = redirectOf(base, pathname, hash, all, sections);

  // Cuántas veces se ha abierto cada uno. Mientras la dirección va de paso a otra no cuenta como visita
  const [visits, setVisits] = useState<Readonly<Record<string, number>>>({});
  const [shown, setShown] = useState<string | null>(null);
  if (moved === null && shown !== id) {
    setShown(id);
    if (current) setVisits((before) => ({ ...before, [id]: (before[id] ?? 0) + 1 }));
  }
  if (moved !== null) return <Navigate to={{ pathname: moved, search }} state={state} replace />;

  const line = current ? (lines[current.id] ?? null) : null;
  const mounted = sections.filter(
    (section) => (visits[section.id] ?? 0) > 0 && (keepVisited || section.id === id),
  );
  const menu = { base, label, groups: visible, active: active?.id, pending };

  return (
    <div data-panel-frame className="lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)]">
      {wide ? (
        // La barra de arriba mide lo de topbar más su línea
        <aside className="sticky top-[calc(var(--spacing-topbar)+1px)] h-[calc(100dvh-var(--spacing-topbar)-1px)] self-start overflow-y-auto overscroll-contain border-r border-line bg-surface px-3 py-5">
          <PanelMenu {...menu} />
        </aside>
      ) : null}
      <div className="flex min-w-0 flex-col gap-6">
        {wide ? null : <MenuDrawer menu={menu} title={active?.title ?? label} />}
        <div className="mx-auto flex w-full max-w-content flex-col gap-6 px-5 pb-6 lg:px-6 lg:pt-8 lg:pb-10">
          {current ? <ScreenHeader title={current.heading ?? current.title} /> : null}
          {current && (line ?? current.hint) ? (
            <p
              className={cn('-mt-4', line?.alert ? 'font-semibold text-warning' : 'text-fg-muted')}
            >
              {line?.status ?? current.hint}
            </p>
          ) : null}
          {mounted.map((section) => (
            <SectionBody
              key={section.id}
              section={section}
              visit={visits[section.id] ?? 0}
              hidden={section.id !== id}
            />
          ))}
          {/* Lo que no es un apartado, como la página de un curso */}
          <Outlet />
        </div>
        <Suspense fallback={null}>
          <AppFooter />
        </Suspense>
      </div>
    </div>
  );
}

function SectionBody({
  section,
  visit,
  hidden,
}: {
  section: PanelSection;
  visit: number;
  hidden: boolean;
}) {
  const nesting = useMemo(
    () => ({ title: section.title, visit, page: true }),
    [section.title, visit],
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
      className={
        section.bare
          ? 'flex flex-col gap-5'
          : 'rounded-[1.3rem] border border-line bg-surface p-4 sm:p-5'
      }
    >
      <CardNestingContext value={nesting}>{body}</CardNestingContext>
    </div>
  );
}

interface MenuProps {
  base: string;
  label: string;
  groups: readonly PanelGroup[];
  active: string | undefined;
  pending: Readonly<Record<string, number>>;
}

function PanelMenu({
  base,
  label,
  groups,
  active,
  pending,
  onChoose,
}: MenuProps & { onChoose?: () => void }) {
  return (
    <nav aria-label={label} className="flex flex-col gap-5">
      {groups.map((group) => {
        const list = (
          <ul
            aria-label={group.title ?? undefined}
            className="m-0 flex list-none flex-col gap-0.5 p-0"
          >
            {group.sections.map((section) => {
              const here = section.id === active;
              const count = pending[section.id] ?? 0;
              const Icon = section.icon;
              return (
                <li key={section.id}>
                  <Link
                    to={sectionPath(base, section.id)}
                    aria-current={here ? 'page' : undefined}
                    onClick={onChoose}
                    className={cn(
                      'flex min-h-touch items-center gap-3 rounded-md px-3 py-2 text-sm leading-snug font-semibold',
                      here ? 'bg-primary text-primary-fg' : 'text-fg hover:bg-muted',
                    )}
                  >
                    <Icon
                      aria-hidden
                      strokeWidth={2}
                      className={cn('size-5 shrink-0', !here && 'text-fg-muted')}
                    />
                    <span className="min-w-0 flex-1">{section.title}</span>{' '}
                    {count > 0 ? (
                      <span
                        className={cn(
                          'grid min-h-6 min-w-6 shrink-0 place-items-center rounded-full px-1.5 text-xs font-bold tabular-nums',
                          here ? 'bg-surface text-fg' : 'bg-warning-soft text-warning',
                        )}
                      >
                        <span aria-hidden>{count}</span>
                        <span className="sr-only">{text.pending(count)}</span>
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        );
        return group.title === null ? (
          <div key="inicio">{list}</div>
        ) : (
          <div key={group.title} className="flex flex-col gap-1">
            {/* El nombre del grupo ya lo lleva la lista. No es un encabezado, para no ir antes del título de la página */}
            <p aria-hidden className="m-0 px-3 text-xs font-bold text-fg-muted">
              {group.title}
            </p>
            {list}
          </div>
        );
      })}
    </nav>
  );
}

/** El menú del teléfono. El botón se queda a la vista al bajar, y dice en qué apartado se está */
function MenuDrawer({ menu, title }: { menu: MenuProps; title: string }) {
  const [open, setOpen] = useState(false);
  const chose = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <div className="sticky bg-surface top-14 z-10 flex items-center gap-3 border-b border-line px-5 py-2">
      <Button
        ref={button}
        variant="secondary"
        size="sm"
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
      <span aria-hidden className="min-w-0 truncate text-sm font-semibold text-fg-muted">
        {title}
      </span>
      <SideDrawer
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        side="left"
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
        <PanelMenu
          {...menu}
          onChoose={() => {
            chose.current = true;
            setOpen(false);
          }}
        />
      </SideDrawer>
    </div>
  );
}
