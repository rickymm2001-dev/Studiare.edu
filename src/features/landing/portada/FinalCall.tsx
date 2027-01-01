// La llamada final, con el Inicio de la alumna en captura real
import { Link } from 'react-router';
import { catalogPath } from '@/features/store/paths';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { SectionHead } from './SectionHead';
import { Shot } from './Shot';
import { SECTION_IDS } from './sections';

const text = landingLaneText.pregrado;

export function FinalCall() {
  return (
    <section id={SECTION_IDS.final} aria-labelledby="cierre-titulo" className="po-section">
      <div className="po-container po-final">
        <SectionHead id="cierre-titulo" title={text.final.title} intro={text.final.text}>
          <div className="po-actions">
            <Link to={accessLaneText.paths.signUp} className="po-btn po-btn--main">
              {text.cta}
            </Link>
            <Link to={catalogPath} className="po-btn po-btn--ghost">
              {text.catalogCta}
            </Link>
          </div>
        </SectionHead>
        <div className="po-window">
          <Shot name="inicio-pc" sizes="(min-width: 1280px) 1216px, 100vw" />
        </div>
        <p className="po-note">{text.final.note}</p>
      </div>
    </section>
  );
}
