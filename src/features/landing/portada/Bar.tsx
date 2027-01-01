// La barra de la portada. El logotipo, los enlaces a las secciones, Entrar, Crear cuenta y el cambio de modo. Al bajar se
// encoge en una píldora flotante (data-shrunk)
import { useMemo } from 'react';
import { Link } from 'react-router';
import { ThemeToggle } from '@/app/layout/ThemeToggle';
import logoUrl from '@/assets/brand/studiare-logo.png';
import logoDarkUrl from '@/assets/brand/studiare-logo-dark.png';
import { BRAND } from '@/config/brand';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { useActiveSection, useIsDark, useScrolled } from './hooks';
import { SECTION_IDS, type PortadaLink } from './sections';

const text = landingLaneText.pregrado;
const paths = accessLaneText.paths;

export function Bar({ links }: { links: readonly PortadaLink[] }) {
  const shrunk = useScrolled();
  const dark = useIsDark();
  const ids = useMemo(() => links.filter((link) => !link.to).map((link) => link.id), [links]);
  const active = useActiveSection(ids);
  return (
    <header className="po-bar" data-shrunk={shrunk || undefined}>
      <div className="po-bar__body">
        <a href={`#${SECTION_IDS.hero}`} className="po-bar__logo" aria-label={text.nav.home}>
          <img src={dark ? logoDarkUrl : logoUrl} alt={BRAND.name} width={297} height={64} />
        </a>
        <nav aria-label={text.nav.label} className="po-bar__nav">
          {links.map((link) =>
            link.to ? (
              <Link key={link.id} to={link.to} className="po-bar__link">
                {link.label}
              </Link>
            ) : (
              <a
                key={link.id}
                href={`#${link.id}`}
                aria-current={active === link.id ? 'true' : undefined}
                className="po-bar__link"
              >
                {link.label}
              </a>
            ),
          )}
        </nav>
        <div className="po-bar__actions">
          <Link to={paths.signIn} className="po-bar__login">
            {text.nav.login}
          </Link>
          <Link to={paths.signUp} className="po-btn po-btn--main po-btn--sm">
            {text.cta}
          </Link>
          <ThemeToggle tone="light" />
        </div>
      </div>
    </header>
  );
}
