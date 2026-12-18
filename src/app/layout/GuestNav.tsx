// Lo que lleva la barra superior de quien todavía no entra y mira el catálogo público (replanteo). Los enlaces
// a Blog (con su bandera) y a Cursos y las dos puertas de acceso, sin el menú del alumno ni el dock de abajo.
import { Link, useLocation } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { accessLaneText } from '@/i18n/lanes/access';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { CartBadgeSlot } from './CartBadgeSlot';
import { ThemeToggle } from './ThemeToggle';

export function GuestNav({
  lost = false,
}: {
  /** La dirección no existe (página no encontrada). Ningún enlace queda marcado como la pantalla abierta */
  lost?: boolean;
}) {
  const text = shellNavText.guest;
  const { pathname } = useLocation();
  // El blog es un enlace más, solo con la bandera blog. En sus pantallas la activa es Blog y no Cursos
  const blog = isFeatureEnabled('blog');
  const inBlog =
    pathname === shellNavText.paths.blog || pathname.startsWith(`${shellNavText.paths.blog}/`);
  const active = 'border-b-2 border-topbar-fg font-semibold';
  const idle = 'border-b-2 border-transparent font-medium hover:border-line-strong';
  return (
    <nav aria-label={text.label} className="ml-1 flex min-w-0 flex-1 items-center gap-1 sm:gap-3">
      {/* En computadora los enlaces van donde empiezan los de la barra con sesión, Blog primero y luego Cursos, como
          en la barra del visitante de las láminas del rediseño (14 de diciembre de 2026) */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-3 lg:ml-80 lg:gap-[5.05rem]">
        {blog ? (
          <Link
            to={shellNavText.paths.blog}
            aria-current={inBlog ? 'page' : undefined}
            // Bajo 360 px, con algo en el carrito, la barra no cabe. Ahí se queda solo Cursos (medido a 320 px)
            className={`inline-flex min-h-touch items-center px-0.5 text-sm text-topbar-fg max-[359px]:hidden ${inBlog ? active : idle}`}
          >
            {shellNavText.nav.blog}
          </Link>
        ) : null}
        <Link
          to={shellNavText.paths.catalog}
          aria-current={inBlog || lost ? undefined : 'page'}
          className={`inline-flex min-h-touch items-center px-0.5 text-sm text-topbar-fg ${inBlog || lost ? idle : active}`}
        >
          {shellNavText.nav.catalog}
        </Link>
      </div>
      <div className="ml-auto flex items-center gap-0.5 sm:gap-2">
        <CartBadgeSlot />
        <span className="max-sm:hidden">
          <ThemeToggle tone="light" />
        </span>
        <Link
          to={accessLaneText.paths.signIn}
          className="inline-flex min-h-touch items-center rounded-full px-2 text-sm font-semibold whitespace-nowrap text-topbar-fg hover:bg-muted sm:px-3"
        >
          {text.signIn}
        </Link>
        <Link
          to={accessLaneText.paths.signUp}
          className="inline-flex min-h-touch items-center rounded-full bg-primary px-3 text-sm font-semibold whitespace-nowrap text-primary-fg hover:bg-primary-hover sm:px-4"
        >
          {text.signUp}
        </Link>
      </div>
    </nav>
  );
}
