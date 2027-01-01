// La llamada final. El texto y los botones a un lado, y al otro la computadora con el Inicio de la alumna en captura real,
// apoyada en el borde de la sección. Se abre al llegar, con la marca que pone useReveal en data-reveal
import { Link } from 'react-router';
import { catalogPath } from '@/features/store/paths';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { Laptop } from './Anywhere';
import { SectionHead } from './SectionHead';
import { Shot } from './Shot';
import { SECTION_IDS } from './sections';

const text = landingLaneText.pregrado;

export function FinalCall() {
  return (
    <section id={SECTION_IDS.final} aria-labelledby="cierre-titulo" className="po-section po-final">
      <div className="po-container po-final__grid">
        <SectionHead
          id="cierre-titulo"
          title={text.final.title}
          intro={text.final.text}
          align="start"
        >
          <div className="po-actions">
            <Link to={accessLaneText.paths.signUp} className="po-btn po-btn--main">
              {text.cta}
            </Link>
            <Link to={catalogPath} className="po-btn po-btn--ghost">
              {text.catalogCta}
            </Link>
          </div>
          <p className="po-note">{text.final.note}</p>
        </SectionHead>
        <div className="po-final__laptop" data-reveal>
          <Laptop>
            <Shot
              name="inicio-pc"
              sizes="(min-width: 1280px) 650px, (min-width: 960px) 52vw, 92vw"
            />
          </Laptop>
        </div>
      </div>
    </section>
  );
}
