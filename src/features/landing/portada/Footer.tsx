// El pie de la portada. El logotipo con el eslogan en grande, las secciones, la cuenta y lo legal. Sin redes, porque no hay
// cuentas oficiales que enlazar
import { ArrowUp } from 'lucide-react';
import { Link } from 'react-router';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { screenPath } from '@/app/screens';
import logoUrl from '@/assets/brand/studiare-logo.png';
import logoDarkUrl from '@/assets/brand/studiare-logo-dark.png';
import { BRAND } from '@/config/brand';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { legalText } from '@/i18n/legal';
import { useIsDark, useSignInPath } from './hooks';
import { SECTION_IDS, type PortadaLink } from './sections';

const text = landingLaneText.pregrado;
const paths = accessLaneText.paths;

export function Footer({ links }: { links: readonly PortadaLink[] }) {
  const dark = useIsDark();
  const signInPath = useSignInPath();
  return (
    <footer className="po-foot">
      <div className="po-container">
        <div className="po-foot__grid">
          <div className="po-foot__brand">
            <img
              src={dark ? logoDarkUrl : logoUrl}
              alt={BRAND.name}
              width={297}
              height={64}
              loading="lazy"
              className="po-foot__logo"
            />
            <p className="po-foot__slogan">{text.footer.slogan}</p>
          </div>
          <div>
            <h2 className="po-foot__title">{text.footer.sections}</h2>
            <ul>
              {links.map((link) => (
                <li key={link.id}>
                  {link.to ? (
                    <Link to={link.to}>{link.label}</Link>
                  ) : (
                    <a href={`#${link.id}`}>{link.label}</a>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="po-foot__title">{text.footer.account}</h2>
            <ul>
              <li>
                <Link to={paths.signUp}>{text.cta}</Link>
              </li>
              <li>
                <Link to={signInPath}>{text.nav.login}</Link>
              </li>
              {/* La Ayuda, con las preguntas frecuentes y el contacto. Se lee sin cuenta */}
              <li>
                <Link to={shellNavText.paths.help}>{shellNavText.nav.help}</Link>
              </li>
            </ul>
          </div>
          <div>
            <h2 className="po-foot__title">{text.footer.legal}</h2>
            <ul>
              <li>
                <Link to={screenPath('privacyNotice')}>{legalText.links.privacy}</Link>
              </li>
              <li>
                <Link to={screenPath('terms')}>{legalText.links.terms}</Link>
              </li>
              <li>
                <Link to={LEGAL_REFUNDS_PATH}>{text.footer.refunds}</Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="po-foot__bottom">
          <span>{text.footer.rights(new Date().getFullYear())}</span>
          <a href={`#${SECTION_IDS.hero}`}>
            {text.footer.backToTop}
            <ArrowUp aria-hidden />
          </a>
        </div>
      </div>
    </footer>
  );
}
