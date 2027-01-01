// El inicio de la portada. La frase manda, centrada en toda la primera pantalla, con el isotipo a un lado como en el
// logotipo (arriba en el teléfono). La ventana del visor asoma justo en el borde de abajo, solo su encabezado, y al bajar
// sale completa con el haz de luz que la rodea en los dos azules de Studiare. El titular recibe el foco al llegar a la
// página, como en las demás pantallas
import { useRef } from 'react';
import { Link } from 'react-router';
import { catalogPath } from '@/features/store/paths';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { useIsDark, useOnScreen } from './hooks';
import { Shot } from './Shot';
import { SECTION_IDS } from './sections';
import { shotFor, shotSrcSet } from './shots';

const text = landingLaneText.pregrado;

// El isotipo, calcado del de src/assets/brand con curvas limpias. El de allá mide 64 puntos y el de PlayMark está hecho para
// verse del tamaño de un icono, así que los dos se ven mordidos a este tamaño
const MARK_BODY =
  'M0 9.6C0 4.1 4.1 0 9.6 0C11.6 0 13.2.4 14.9 1.3L21 4.5C14.9 6.6 11.6 11.9 11.6 18.2C11.6 25.9 16.6 30.7 24.4 33.1C27.2 34 29.6 34.4 32.1 35.3C37.4 37.2 40.6 40.5 40.6 45.2C40.6 48.4 39.1 50.7 36.1 52.2L14.9 62.9C13.2 63.7 11.6 64 9.6 64C4.1 64 0 59.9 0 54.4Z';
const MARK_ACCENT =
  'M19.5 18.3C19.5 13.5 23.4 10.9 28.9 10.9C32.3 10.9 34.2 11.2 36.6 12.5L55.2 22.1C59.3 24.2 61.7 27.7 61.7 32C61.7 36.3 59.3 39.6 55.2 41.7L48.6 45.1C48.1 35.7 42.5 30.1 33.3 27.3C30.5 26.5 28.1 26.3 25.7 25.5C21.7 24.2 19.5 21.8 19.5 18.3Z';

export function Hero() {
  const [first, second] = text.hero.titleLines;
  const phone = shotFor('clase-tel', useIsDark());
  const stage = useRef<HTMLDivElement>(null);
  // Fuera de pantalla el haz se queda quieto
  const lit = useOnScreen(stage, 0);
  return (
    <section id={SECTION_IDS.hero} aria-labelledby="hero-title" className="po-hero">
      <div className="po-hero__screen">
        <div className="po-hero__phrase">
          <svg viewBox="0 0 62 64" className="po-hero__mark" aria-hidden focusable="false">
            <path d={MARK_BODY} />
            <path d={MARK_ACCENT} />
          </svg>
          <h1 id="hero-title" tabIndex={-1} className="po-hero__title outline-none">
            <span>{first}</span> <span>{second}</span>
          </h1>
        </div>
        <p className="po-lead po-hero__lead">{text.hero.lead}</p>
        <div className="po-actions po-hero__actions">
          <Link to={accessLaneText.paths.signUp} className="po-btn po-btn--main">
            {text.cta}
          </Link>
          <Link to={catalogPath} className="po-btn po-btn--ghost">
            {text.catalogCta}
          </Link>
        </div>
      </div>
      <div ref={stage} className="po-hero__stage" data-lit={lit || undefined}>
        <div className="po-hero__window">
          <span className="po-hero__glow" aria-hidden>
            <i />
            <i />
          </span>
          <div className="po-window">
            <picture>
              <source
                media="(max-width: 639px)"
                srcSet={shotSrcSet(phone)}
                sizes="78vw"
                width={phone.width}
                height={phone.height}
              />
              <Shot name="clase-pc" sizes="(min-width: 1280px) 1216px, 94vw" priority />
            </picture>
          </div>
          <span className="po-hero__beam" aria-hidden>
            <i />
            <i />
          </span>
        </div>
        <p className="po-note">{text.hero.note}</p>
      </div>
    </section>
  );
}
