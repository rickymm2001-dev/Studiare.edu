// El inicio de la portada. La frase centrada en la pantalla y, apenas asomada abajo, la ventana del visor con su haz de luz.
// El titular recibe el foco al llegar a la página, como en las demás pantallas
import { Link } from 'react-router';
import { catalogPath } from '@/features/store/paths';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { Shot } from './Shot';
import { SECTION_IDS } from './sections';

const text = landingLaneText.pregrado;

export function Hero() {
  const [first, second] = text.hero.titleLines;
  return (
    <section id={SECTION_IDS.hero} aria-labelledby="hero-title" className="po-hero">
      <div className="po-container">
        <h1 id="hero-title" tabIndex={-1} className="po-hero__title outline-none">
          <span>{first}</span> <span>{second}</span>
        </h1>
        <p className="po-lead">{text.hero.lead}</p>
        <div className="po-actions">
          <Link to={accessLaneText.paths.signUp} className="po-btn po-btn--main">
            {text.cta}
          </Link>
          <Link to={catalogPath} className="po-btn po-btn--ghost">
            {text.catalogCta}
          </Link>
        </div>
        <div className="po-window po-hero__window">
          <Shot name="clase-pc" sizes="(min-width: 1280px) 1216px, 100vw" priority />
        </div>
        <p className="po-note">{text.hero.note}</p>
      </div>
    </section>
  );
}
