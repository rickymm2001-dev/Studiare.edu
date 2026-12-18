// Pie de la app en pregrado. Una línea discreta al final de cada pantalla con la Ayuda, el aviso de privacidad, los
// términos, la política de devoluciones y el contacto, para que nadie tenga que buscarlos en Configuración. Lo pinta
// el marco (AppShell) con carga diferida, así no pesa en el JavaScript inicial. El contacto lleva a esa parte de la
// página de Ayuda, que es la que sabe si hay correo o WhatsApp configurados
import { Link } from 'react-router';
import { legalText } from '@/i18n/legal';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { LEGAL_REFUNDS_PATH } from '../routes/legal';
import { screenPath } from '../screens';

const text = shellNavText.footer;

/** A dónde lleva Contacto. La tarjeta de contacto de la página de Ayuda */
export const FOOTER_CONTACT_PATH = `${shellNavText.paths.help}#contacto`;

const LINKS: readonly { to: string; label: string }[] = [
  { to: shellNavText.paths.help, label: shellNavText.nav.help },
  { to: screenPath('privacyNotice'), label: legalText.links.privacy },
  { to: screenPath('terms'), label: legalText.links.terms },
  { to: LEGAL_REFUNDS_PATH, label: text.refunds },
  { to: FOOTER_CONTACT_PATH, label: text.contact },
];

export function AppFooter() {
  return (
    <footer className="mx-auto w-full max-w-content px-5 pb-4 text-sm text-fg-muted lg:px-8 lg:pb-6">
      <nav aria-label={text.label} className="border-t border-line pt-2">
        <ul className="m-0 flex list-none flex-wrap items-center gap-x-5 gap-y-0 p-0">
          {LINKS.map((link) => (
            <li key={link.to}>
              <Link
                to={link.to}
                className="inline-flex min-h-11 items-center underline-offset-4 hover:text-fg hover:underline"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
