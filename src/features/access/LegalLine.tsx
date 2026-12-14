// El renglón de Términos y Aviso de privacidad bajo los formularios de crear cuenta y entrar (láminas 32 y 33).
// Los dos enlaces abren en otra pestaña, para no perder lo que el alumno ya escribió
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { accessLaneText } from '@/i18n/lanes/access';

const text = accessLaneText.signUp;

export function LegalLine() {
  return (
    <p className="ax-legal">
      {text.legalLead}{' '}
      <Link to={screenPath('terms')} target="_blank" rel="noopener">
        {text.legalTerms}
        <span className="sr-only"> ({text.legalNewTab})</span>
      </Link>{' '}
      {text.legalAnd}{' '}
      <Link to={screenPath('privacyNotice')} target="_blank" rel="noopener">
        {text.legalPrivacy}
        <span className="sr-only"> ({text.legalNewTab})</span>
      </Link>
      .
    </p>
  );
}
