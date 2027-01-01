// Menú de Cuenta de pregrado (replanteo). En computadora es un botón con la foto o las iniciales a la
// derecha de la barra que abre un panel de navegación propio (sin librería, para cuidar el peso del arranque), con el nombre y el correo,
// Invitar, Configuración, Ayuda, las secciones de rol, los textos legales y Cerrar sesión. En el teléfono el mismo contenido va en la
// hoja de abajo (MoreSheet) con el resumen y el cierre de sesión de aquí. Es ligero. Cerrar sesión usa la
// acción de las preferencias, que baja la nube con un import dinámico.
import { ChevronDown, Compass, LogOut } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { Link, useLocation } from 'react-router';
import type { User } from '@/data/schemas/people';
import { useAccount } from '@/features/shared/useAccount';
import { NAV_TOP_MORE_ANCHOR } from '@/features/tour/anchors';
import { requestTour } from '@/features/tour/tourRequest';
import { tourAvailable } from '@/features/tour/tourState';
import { t } from '@/i18n/core';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { Avatar } from '@/ui/components/avatar';
import { cn } from '@/ui/cn';
import { accountSections, isAccountActive, isNavItemActive, type RoleNav } from '../navigation';
import { LEGAL_REFUNDS_PATH } from '../routes/legal';
import { usePreferences } from '../preferences';
import { screenPath } from '../screens';
import { useSignOut } from '../signOut';
import { sectionsFor, useInviteWithoutCredits } from './useInviteWithoutCredits';

/** El nombre y, si hay uno distinto, el correo del alumno */
export function AccountSummary({ user, className }: { user: User; className?: string }) {
  const account = useAccount(user.id);
  const email = account?.email ?? null;
  return (
    <div className={cn('flex min-w-0 items-center gap-3', className)}>
      <Avatar name={user.alias} avatar={account?.avatar} className="size-10 shrink-0" />
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-bold text-fg">{user.alias}</span>
        {email && email !== user.alias ? (
          <span className="truncate text-sm text-fg-muted">{email}</span>
        ) : null}
      </div>
    </div>
  );
}

/** Cerrar sesión de la hoja del teléfono */
export function AccountSignOutButton({ className, onClick, ...props }: ComponentProps<'button'>) {
  const signOut = useSignOut();
  return (
    <button
      type="button"
      className={cn(
        'flex min-h-12 w-full items-center gap-3 rounded-md px-3 font-medium text-fg hover:bg-muted',
        className,
      )}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        signOut();
      }}
    >
      <LogOut aria-hidden strokeWidth={2} className="size-5 shrink-0" />
      {t.accounts.access.signOut}
    </button>
  );
}

/** Vuelve a mostrar el recorrido guiado, desde cualquier pantalla. Solo a quien lo tiene, los alumnos y los instructores */
export function AccountTourButton({ className, onClick, ...props }: ComponentProps<'button'>) {
  const available = tourAvailable(usePreferences((state) => state.role));
  if (!available) return null;
  return (
    <button
      type="button"
      className={cn(
        'flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-left font-medium text-fg hover:bg-muted',
        className,
      )}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        requestTour();
      }}
    >
      <Compass aria-hidden strokeWidth={2} className="size-5 shrink-0" />
      {shellNavText.account.tour}
    </button>
  );
}

const itemClass =
  'flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm font-medium text-fg hover:bg-muted';

// Los textos legales. En computadora ya no van al pie de cada vista, se abren desde el perfil (nota de Ricardo en la
// lámina 4). El teléfono y quien no ha entrado conservan el pie (AppFooter)
const LEGAL_LINKS: readonly { to: string; label: string }[] = [
  { to: screenPath('privacyNotice'), label: shellNavText.footer.privacy },
  { to: screenPath('terms'), label: shellNavText.footer.terms },
  { to: LEGAL_REFUNDS_PATH, label: shellNavText.footer.refunds },
  { to: shellNavText.paths.helpContact, label: shellNavText.footer.contact },
];

/**
 * Con named va en la barra del título de computadora, junto al menú lateral. Lleva el nombre a la vista y los textos
 * legales, y no repite lo que ya está en el menú. Sin él va en la barra de arriba del teléfono y la tableta
 */
export function AccountMenu({
  nav,
  user,
  named = false,
}: {
  nav: RoleNav;
  user: User;
  named?: boolean;
}) {
  const { pathname } = useLocation();
  const signOut = useSignOut();
  const sections = sectionsFor(accountSections(nav, named), useInviteWithoutCredits(nav));
  const active = isAccountActive(nav, pathname, named);
  const text = shellNavText.account;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  // Se cierra al tocar fuera, al salir el foco y con Escape, que devuelve el foco al botón
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        // Con el nombre a la vista, el que se escucha lo incluye, para que el control por voz lo encuentre
        aria-label={named ? text.titleOf(user.alias) : text.title}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-current={active ? 'true' : undefined}
        data-tour={NAV_TOP_MORE_ANCHOR}
        onClick={() => {
          setOpen((value) => !value);
        }}
        className={cn(
          'flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface py-0.5 pr-2 pl-0.5 text-topbar-fg hover:bg-muted',
          named && 'pl-1 min-[75rem]:gap-2.5 min-[75rem]:pr-3',
          active && 'border-topbar-fg',
        )}
      >
        <AccountAvatar user={user} />
        {named ? (
          // En una computadora angosta quedan las iniciales, como el buscador, para dejarle el lugar al título
          <span className="hidden max-w-40 truncate text-[0.8125rem] font-bold min-[75rem]:block">
            {user.alias}
          </span>
        ) : null}
        <ChevronDown aria-hidden className={cn('size-4 shrink-0', open && 'rotate-180')} />
      </button>
      {open ? (
        <div
          id={panelId}
          data-account-panel
          className="animate-rise absolute top-full right-0 z-50 mt-2 flex max-h-[calc(100dvh-6rem)] w-72 max-w-[calc(100vw-2rem)] flex-col gap-1 overflow-y-auto rounded-lg border border-line bg-surface p-2 shadow-raised"
        >
          <div className="px-3 py-2">
            <span className="sr-only">{text.signedInAs}. </span>
            <AccountSummary user={user} />
          </div>
          <nav aria-label={text.title} className="flex flex-col gap-1">
            {sections.map((section, index) => (
              <div key={section.label ?? index} className="flex flex-col gap-0.5">
                <div aria-hidden className="my-1 h-px bg-line" />
                {section.label ? <p className="eyebrow px-3 pt-1">{section.label}</p> : null}
                {section.items.map((item) => (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={close}
                    aria-current={isNavItemActive(item, pathname) ? 'page' : undefined}
                    className={cn(
                      itemClass,
                      isNavItemActive(item, pathname) &&
                        'bg-primary-soft font-semibold text-primary-ink',
                    )}
                  >
                    <item.icon aria-hidden strokeWidth={2} className="size-5 shrink-0" />
                    {item.label}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
          {named ? (
            <nav aria-label={text.legal} className="flex flex-col">
              <div aria-hidden className="my-1 h-px bg-line" />
              {LEGAL_LINKS.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={close}
                  className="flex min-h-9 items-center rounded-md px-3 text-[0.8125rem] text-fg-muted hover:bg-muted hover:text-fg"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          ) : null}
          <div aria-hidden className="my-1 h-px bg-line" />
          <AccountTourButton onClick={close} className={itemClass} />
          <button
            type="button"
            className={cn(itemClass, 'w-full text-left')}
            onClick={() => {
              close();
              signOut();
            }}
          >
            <LogOut aria-hidden strokeWidth={2} className="size-5 shrink-0" />
            {t.accounts.access.signOut}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function AccountAvatar({ user }: { user: User }) {
  const account = useAccount(user.id);
  return <Avatar name={user.alias} avatar={account?.avatar} className="size-8 shrink-0" />;
}
