// Lo que lleva la barra superior de quien todavía no entra y mira el catálogo público (replanteo). Solo el
// enlace a Cursos y las dos puertas de acceso, sin el menú del alumno ni el dock de abajo.
import { Link } from 'react-router';
import { accessLaneText } from '@/i18n/lanes/access';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { CartBadgeSlot } from './CartBadgeSlot';
import { ThemeToggle } from './ThemeToggle';

export function GuestNav() {
  const text = shellNavText.guest;
  return (
    <nav aria-label={text.label} className="ml-1 flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
      <Link
        to={shellNavText.paths.catalog}
        aria-current="page"
        className="inline-flex min-h-touch items-center border-b-2 border-topbar-fg px-0.5 text-sm font-semibold text-topbar-fg"
      >
        {shellNavText.nav.catalog}
      </Link>
      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <CartBadgeSlot />
        <span className="max-sm:hidden">
          <ThemeToggle tone="light" />
        </span>
        <Link
          to={accessLaneText.paths.signIn}
          className="inline-flex min-h-touch items-center rounded-full px-3 text-sm font-semibold text-topbar-fg hover:bg-muted"
        >
          {text.signIn}
        </Link>
        <Link
          to={accessLaneText.paths.signUp}
          className="inline-flex min-h-touch items-center rounded-full bg-primary px-4 text-sm font-semibold whitespace-nowrap text-primary-fg hover:bg-primary-hover"
        >
          {text.signUp}
        </Link>
      </div>
    </nav>
  );
}
