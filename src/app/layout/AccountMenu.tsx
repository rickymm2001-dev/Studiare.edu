// Menú de Cuenta de pregrado (replanteo). En computadora es un botón con la foto o las iniciales a la
// derecha de la barra que abre un panel de navegación propio (sin librería, para cuidar el peso del arranque), con el nombre y el correo, Progreso, Calendario,
// Invitar, Configuración, las secciones de rol y Cerrar sesión. En el teléfono el mismo contenido va en la
// hoja de abajo (MoreSheet) con el resumen y el cierre de sesión de aquí. Es ligero. Cerrar sesión usa la
// acción de las preferencias, que baja la nube con un import dinámico.
import { ChevronDown, ChevronUp, LogOut } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import type { User } from '@/data/schemas/people';
import { useAccount } from '@/features/shared/useAccount';
import { NAV_TOP_MORE_ANCHOR } from '@/features/tour/anchors';
import { t } from '@/i18n/core';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { Avatar } from '@/ui/components/avatar';
import { cn } from '@/ui/cn';
import { accountSections, isAccountActive, isNavItemActive, type RoleNav } from '../navigation';
import { useSignOut } from '../signOut';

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
export function AccountSignOutButton({ className }: { className?: string }) {
  const signOut = useSignOut();
  return (
    <button
      type="button"
      onClick={signOut}
      className={cn(
        'flex min-h-12 w-full items-center gap-3 rounded-md px-3 font-medium text-fg hover:bg-muted',
        className,
      )}
    >
      <LogOut aria-hidden strokeWidth={2} className="size-5 shrink-0" />
      {t.accounts.access.signOut}
    </button>
  );
}

const itemClass =
  'flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm font-medium text-fg hover:bg-muted';

/**
 * bar es la barra de arriba, donde el panel cuelga del botón. side es el pie del menú lateral, con el nombre a la vista y
 * el panel hacia arriba, encima del contenido si el menú está abatido
 */
export function AccountMenu({
  nav,
  user,
  placement = 'bar',
}: {
  nav: RoleNav;
  user: User;
  placement?: 'bar' | 'side';
}) {
  const side = placement === 'side';
  const { pathname } = useLocation();
  const signOut = useSignOut();
  const sections = accountSections(nav);
  const active = isAccountActive(nav, pathname);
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
    <div ref={rootRef} className={cn('relative shrink-0', side && 'w-full')}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={text.title}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-current={active ? 'true' : undefined}
        data-tour={NAV_TOP_MORE_ANCHOR}
        onClick={() => {
          setOpen((value) => !value);
        }}
        title={side ? text.title : undefined}
        className={cn(
          'flex shrink-0 items-center text-topbar-fg hover:bg-muted',
          side
            ? 'min-h-touch w-full gap-2.5 overflow-hidden rounded-md px-[0.46rem]'
            : 'min-h-10 gap-1.5 rounded-full border border-line bg-surface py-0.5 pr-2 pl-0.5',
          active && (side ? 'bg-primary-soft' : 'border-topbar-fg'),
        )}
      >
        <AccountAvatar user={user} />
        {side ? (
          <span data-side-text className="flex min-w-0 flex-1 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-left text-sm font-semibold">
              {user.alias}
            </span>
            <ChevronUp aria-hidden className="size-4 shrink-0" />
          </span>
        ) : (
          <ChevronDown aria-hidden className="size-4 shrink-0" />
        )}
      </button>
      {open ? (
        <div
          id={panelId}
          data-account-panel
          className={cn(
            'animate-rise absolute z-50 flex max-h-[calc(100dvh-6rem)] w-72 max-w-[calc(100vw-2rem)] flex-col gap-1 overflow-y-auto rounded-lg border border-line bg-surface p-2 shadow-raised',
            side ? 'bottom-full left-0 mb-2' : 'top-full right-0 mt-2',
          )}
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
          <div aria-hidden className="my-1 h-px bg-line" />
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
