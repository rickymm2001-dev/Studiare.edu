// La barra del título de cada vista en pregrado, en computadora y con sesión (láminas 4 a 8 del rediseño del 28 de
// diciembre de 2026). A la izquierda el nombre de la vista y sus botones, que pone cada pantalla por la ranura
// (viewBarSlot.ts), y a la derecha el buscador, el tema, el carrito, el Pomodoro y el perfil, con su menú de Cuenta. En el
// marco de enfoque queda delgada, con la flecha para salir, el Pomodoro y el tema. Va dentro del contenido,
// para que el salto al contenido y el foco del título al navegar sigan igual. No se queda fija al bajar
import { ArrowLeft, Search } from 'lucide-react';
import {
  lazy,
  Suspense,
  useContext,
  useEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { User } from '@/data/schemas/people';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { cn } from '@/ui/cn';
import { isNavItemActive, type FocusExit, type RoleNav } from '../navigation';
import { screenPath } from '../screens';
import { AccountMenu } from './AccountMenu';
import { CartBadgeSlot } from './CartBadgeSlot';
import { ThemeToggle } from './ThemeToggle';
import { ViewBarSlotContext } from './viewBarSlot';

// La ventana del buscador se baja al abrirla. Si su archivo no llega, el botón queda igual
const SearchPalette = lazy<ComponentType<{ nav: RoleNav; onClose: () => void }>>(() =>
  import('./SearchPalette').then(
    (module) => ({ default: module.SearchPalette }),
    () => ({ default: () => null }),
  ),
);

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
  exit = null,
}: {
  nav: RoleNav;
  user: User | null;
  /** Recibe el lugar donde cada pantalla pone su título */
  slotRef: (node: HTMLElement | null) => void;
  /** El Pomodoro, que se baja aparte */
  extra?: ReactNode;
  /** Con él la barra es la del marco de enfoque, y su flecha lleva ahí */
  exit?: FocusExit | null;
}) {
  const label = sectionLabel(nav, useLocation().pathname);
  return (
    <div data-view-bar className="border-b border-line print:border-0">
      <div
        className={cn(
          'mx-auto flex w-full max-w-content items-center gap-4 px-8',
          // Al ras de la clase, que es más ancha (AppShell)
          exit &&
            'group-has-data-lesson-frame/page:max-w-360 group-has-data-lesson-frame/page:px-6',
          // El título queda al ras del contenido de un cuestionario, con la flecha por fuera
          exit ? 'min-h-topbar gap-1.5 py-2' : 'min-h-view-bar py-3',
        )}
      >
        {exit ? <FocusBack exit={exit} className="-ml-3" /> : null}
        <div ref={slotRef} data-view-title className="min-w-0 flex-1 empty:hidden" />
        {/* Solo se ve si la pantalla no puso el suyo. El lector de pantalla ya lee el título de la pantalla */}
        {label ? (
          <p aria-hidden data-view-fallback className="screen-title m-0 min-w-0 flex-1 truncate">
            {label}
          </p>
        ) : null}
        <div className="ml-auto flex shrink-0 items-center gap-2 print:hidden">
          {exit ? null : <SearchLauncher nav={nav} />}
          <ThemeToggle tone="light" />
          {exit ? null : <CartBadgeSlot />}
          {extra}
          {user && !exit ? <AccountMenu nav={nav} user={user} named /> : null}
        </div>
      </div>
    </div>
  );
}

/** La flecha para salir del marco de enfoque. También la lleva la barra del teléfono */
export function FocusBack({ exit, className }: { exit: FocusExit; className?: string }) {
  const label = shellNavText.focus.backTo(exit.place);
  return (
    <Link
      to={exit.to}
      aria-label={label}
      title={label}
      className={cn(
        'press grid size-touch shrink-0 place-items-center rounded-full text-topbar-fg hover:bg-muted print:hidden',
        className,
      )}
    >
      <ArrowLeft aria-hidden className="size-5" />
    </Link>
  );
}

/** Lo que ya recibe lo que se teclea, donde la diagonal es una letra más */
const TYPING =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]';

/** Buscar, con la tecla diagonal desde cualquier pantalla. Buscar tarjetas usa esa tecla para su propio campo */
export function SearchLauncher({ nav }: { nav: RoleNav }) {
  const text = shellNavText.search;
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const own =
    pathname === screenPath('explore') ||
    (pathname === screenPath('review') && isFeatureEnabled('studyHub'));
  useEffect(() => {
    if (own) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== text.key || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (event.defaultPrevented || target?.closest(TYPING)) return;
      // Con otra ventana abierta el teclado es de ella
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      event.preventDefault();
      setOpen(true);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [own, text.key]);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        // «Buscar» a secas ya es el botón de varias pantallas
        aria-label={text.title}
        title={text.title}
        aria-expanded={open}
        aria-keyshortcuts={own ? undefined : text.key}
        onClick={() => {
          setOpen(true);
        }}
        // En el teléfono y en una computadora angosta va solo el icono
        className="flex h-10 w-10 items-center justify-center gap-2 rounded-full border border-line bg-surface text-sm text-fg-muted hover:bg-muted hover:text-fg max-lg:size-touch max-lg:border-0 max-lg:bg-transparent max-lg:text-topbar-fg min-[75rem]:w-auto min-[75rem]:pr-1.5 min-[75rem]:pl-3 xl:w-44"
      >
        <Search aria-hidden className="size-4 shrink-0" />
        <span className="hidden flex-1 text-left min-[75rem]:block">{text.open}</span>
        {own ? null : (
          <kbd
            aria-hidden
            className="hidden size-7 place-items-center rounded-full bg-muted font-sans text-xs font-bold min-[75rem]:grid"
          >
            {text.key}
          </kbd>
        )}
      </button>
      {open ? (
        <Suspense fallback={null}>
          <SearchPalette
            nav={nav}
            onClose={() => {
              setOpen(false);
            }}
          />
        </Suspense>
      ) : null}
    </>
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
