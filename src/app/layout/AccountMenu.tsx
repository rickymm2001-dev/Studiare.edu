// Menú de Cuenta de pregrado (replanteo). En computadora es un botón con la foto o las iniciales a la
// derecha de la barra que abre un menú accesible de Radix, con el nombre y el correo, Progreso, Calendario,
// Invitar, Configuración, las secciones de rol y Cerrar sesión. En el teléfono el mismo contenido va en la
// hoja de abajo (MoreSheet) con el resumen y el cierre de sesión de aquí. Es ligero. Cerrar sesión usa la
// acción de las preferencias, que baja la nube con un import dinámico.
import { ChevronDown, LogOut } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { Link, useLocation } from 'react-router';
import type { User } from '@/data/schemas/people';
import { useAccount } from '@/features/shared/useAccount';
import { NAV_TOP_MORE_ANCHOR } from '@/features/tour/anchors';
import { t } from '@/i18n/core';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { Avatar } from '@/ui/components/avatar';
import { cn } from '@/ui/cn';
import { accountSections, isAccountActive, isNavItemActive, type RoleNav } from '../navigation';
import { usePreferences } from '../preferences';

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
  const signOut = usePreferences((state) => state.signOut);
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
  'flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm font-medium text-fg outline-none data-[highlighted]:bg-muted';

export function AccountMenu({ nav, user }: { nav: RoleNav; user: User }) {
  const { pathname } = useLocation();
  const signOut = usePreferences((state) => state.signOut);
  const sections = accountSections(nav);
  const active = isAccountActive(nav, pathname);
  const text = shellNavText.account;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={text.title}
          aria-current={active ? 'true' : undefined}
          data-tour={NAV_TOP_MORE_ANCHOR}
          className={cn(
            'flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface py-0.5 pr-2 pl-0.5 text-topbar-fg hover:bg-muted',
            active && 'border-topbar-fg',
          )}
        >
          <AccountAvatar user={user} />
          <ChevronDown aria-hidden className="size-4 shrink-0" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="animate-rise z-50 flex max-h-[calc(100dvh-6rem)] w-72 max-w-[calc(100vw-2rem)] flex-col gap-1 overflow-y-auto rounded-lg border border-line bg-surface p-2 shadow-raised"
        >
          <DropdownMenu.Label className="px-3 py-2">
            <span className="sr-only">{text.signedInAs}. </span>
            <AccountSummary user={user} />
          </DropdownMenu.Label>
          {sections.map((section, index) => (
            <DropdownMenu.Group key={section.label ?? index} className="flex flex-col gap-0.5">
              <DropdownMenu.Separator className="my-1 h-px bg-line" />
              {section.label ? (
                <DropdownMenu.Label className="eyebrow px-3 pt-1">
                  {section.label}
                </DropdownMenu.Label>
              ) : null}
              {section.items.map((item) => (
                <DropdownMenu.Item key={item.path} asChild>
                  <Link
                    to={item.path}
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
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Group>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item className={itemClass} onSelect={signOut}>
            <LogOut aria-hidden strokeWidth={2} className="size-5 shrink-0" />
            {t.accounts.access.signOut}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function AccountAvatar({ user }: { user: User }) {
  const account = useAccount(user.id);
  return <Avatar name={user.alias} avatar={account?.avatar} className="size-8" />;
}
