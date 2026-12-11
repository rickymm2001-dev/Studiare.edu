// Barra clara de la portada, igual en espíritu a la de visitante de la app (GuestNav). Logo, enlaces de sección y,
// a la derecha, Entrar y Crear cuenta. Fija arriba, con borde inferior sutil. En teléfono quedan el logo, Entrar y un
// Crear cuenta compacto, y los enlaces de sección se ocultan
import { Link } from 'react-router';
import logoUrl from '@/assets/brand/studiare-logo.png';
import { BRAND } from '@/config/brand';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';

const text = landingLaneText.pregrado;
const paths = accessLaneText.paths;

/** Un enlace del menú. Con to va a otra ruta, con id baja a esa sección de la portada */
export interface LandingNavItem {
  id: string;
  label: string;
  to?: string;
}

export function LandingNav({
  items,
  activeSection,
}: {
  items: readonly LandingNavItem[];
  activeSection: string | null;
}) {
  return (
    <header className="lm-topbar">
      <div className="ld-container lm-topbar__row">
        <a href="#inicio" className="lm-topbar__home" aria-label={BRAND.name}>
          <img src={logoUrl} alt="" width={148} height={32} className="lm-topbar__logo" />
        </a>
        <nav aria-label={text.nav.label} className="lm-topbar__nav">
          {items.map((item) =>
            item.to ? (
              <Link key={item.id} to={item.to}>
                {item.label}
              </Link>
            ) : (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={activeSection === item.id ? 'true' : undefined}
              >
                {item.label}
              </a>
            ),
          )}
        </nav>
        <div className="lm-topbar__actions">
          <Link to={paths.signIn} className="lm-topbar__login">
            {text.nav.login}
          </Link>
          <Link to={paths.signUp} className="ld-btn ld-btn--navy lm-btn--sm">
            {text.nav.signUp}
          </Link>
        </div>
      </div>
    </header>
  );
}
