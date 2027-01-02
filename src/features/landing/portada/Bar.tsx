// La barra de la portada. El logotipo, los enlaces a las secciones, Entrar, Crear cuenta y el cambio de modo. Al bajar se
// encoge en una píldora flotante (data-shrunk). Sin ancho para los enlaces, en la tableta y el teléfono, van en un menú que
// se despliega bajo la barra. Se cierra con Escape, que regresa el foco a su botón, al elegir, al tocar fuera y al salir
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { ThemeToggle } from '@/app/layout/ThemeToggle';
import logoUrl from '@/assets/brand/studiare-logo.png';
import logoDarkUrl from '@/assets/brand/studiare-logo-dark.png';
import { BRAND } from '@/config/brand';
import { t } from '@/i18n/core';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { useActiveSection, useIsDark, useScrolled, useSignInPath } from './hooks';
import { SECTION_IDS, type PortadaLink } from './sections';

const text = landingLaneText.pregrado;
const paths = accessLaneText.paths;

function BarLinks({
  links,
  active,
  onPick,
}: {
  links: readonly PortadaLink[];
  active: string | null;
  onPick?: () => void;
}) {
  return links.map((link) =>
    link.to ? (
      <Link key={link.id} to={link.to} onClick={onPick} className="po-bar__link">
        {link.label}
      </Link>
    ) : (
      <a
        key={link.id}
        href={`#${link.id}`}
        aria-current={active === link.id ? 'true' : undefined}
        onClick={onPick}
        className="po-bar__link"
      >
        {link.label}
      </a>
    ),
  );
}

/** Se miran todas, también las que no tienen enlace, para que al volver al inicio ninguna se quede encendida */
const ALL_SECTIONS: readonly string[] = Object.values(SECTION_IDS);

export function Bar({ links }: { links: readonly PortadaLink[] }) {
  const shrunk = useScrolled();
  const dark = useIsDark();
  const active = useActiveSection(ALL_SECTIONS);
  const signInPath = useSignInPath();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const body = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      opener.current?.focus();
    };
    // El velo es parte de la barra, así que tocarlo cuenta como tocar fuera del cuerpo
    const onOutside = (event: Event) => {
      if (event.target instanceof Node && !body.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('focusin', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('focusin', onOutside);
    };
  }, [open]);

  return (
    <header
      className="po-bar"
      data-shrunk={shrunk || undefined}
      data-open={open || undefined}
      // La píldora mide lo que piden sus enlaces, que son más con las banderas de planes y de blog
      style={{ '--po-bar-links': links.length } as CSSProperties}
    >
      <div ref={body} className="po-bar__body">
        <a href={`#${SECTION_IDS.hero}`} className="po-bar__logo" aria-label={text.nav.home}>
          <img src={dark ? logoDarkUrl : logoUrl} alt={BRAND.name} width={297} height={64} />
        </a>
        <nav aria-label={text.nav.label} className="po-bar__nav">
          <BarLinks links={links} active={active} />
        </nav>
        <div className="po-bar__actions">
          <Link to={signInPath} className="po-bar__login">
            {text.nav.login}
          </Link>
          <Link to={paths.signUp} className="po-btn po-btn--main po-btn--sm po-bar__signup">
            {text.cta}
          </Link>
          <div className="po-bar__theme">
            <ThemeToggle tone="light" />
          </div>
          <button
            ref={opener}
            type="button"
            className="po-bar__opener"
            aria-label={open ? text.nav.closeMenu : text.nav.openMenu}
            aria-expanded={open}
            aria-controls={open ? menuId : undefined}
            onClick={() => {
              setOpen(!open);
            }}
          >
            <span aria-hidden />
            <span aria-hidden />
          </button>
        </div>
        {open ? (
          <div id={menuId} className="po-bar__menu">
            <nav aria-label={text.nav.menuLabel}>
              <BarLinks links={links} active={active} onPick={close} />
            </nav>
            <ThemeToggle tone="light" caption={t.theme} />
            <Link to={paths.signUp} className="po-btn po-btn--main">
              {text.cta}
            </Link>
          </div>
        ) : null}
      </div>
    </header>
  );
}
