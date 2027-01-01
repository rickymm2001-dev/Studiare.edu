// Las preguntas antes de comprar, en acordeón. Cada respuesta está en la página aunque esté cerrada
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { landingLaneText } from '@/i18n/lanes/landing';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { SectionHead } from './SectionHead';
import { SECTION_IDS } from './sections';

const text = landingLaneText.pregrado.faq;

export function Faq() {
  return (
    <section id={SECTION_IDS.faq} aria-labelledby="preguntas-titulo" className="po-section">
      <div className="po-container po-faq">
        <SectionHead id="preguntas-titulo" title={text.title} intro={text.intro} align="start">
          <p className="po-text">
            <Link to={LEGAL_REFUNDS_PATH} className="po-link">
              {text.refundsLink}
            </Link>
          </p>
          <p className="po-text">
            {text.helpLead} {text.helpText}{' '}
            <Link to={shellNavText.paths.help} className="po-link">
              {text.helpLink}
            </Link>
          </p>
        </SectionHead>
        <div className="po-faq__list">
          {text.items.map(([question, answer]) => (
            <details key={question} className="po-faq__item">
              <summary>
                <span>{question}</span>
                <ChevronDown aria-hidden />
              </summary>
              <p className="po-text">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
