// Recorre Studiare por dentro. Tres pantallas reales en pestañas, que pasan solas si le das play
import { landingLaneText } from '@/i18n/lanes/landing';
import { SectionHead } from './SectionHead';
import { Shot } from './Shot';
import { SECTION_IDS } from './sections';
import type { ShotName } from './shots';

const text = landingLaneText.pregrado;

type TourKey = keyof typeof text.tour.screens;
const SCREENS: readonly [TourKey, ShotName][] = [
  ['review', 'repaso-pc'],
  ['decks', 'mazos-pc'],
  ['notes', 'apuntes-pc'],
];

export function Tour() {
  return (
    <section id={SECTION_IDS.tour} aria-labelledby="producto-titulo" className="po-section">
      <div className="po-container">
        <SectionHead id="producto-titulo" title={text.tour.title} intro={text.tour.intro} />
        <ul className="po-tour">
          {SCREENS.map(([key, shot]) => (
            <li key={key}>
              <h3 className="po-h3">{text.tour.screens[key].label}</h3>
              <p className="po-text">{text.tour.screens[key].text}</p>
              <div className="po-window">
                <Shot name={shot} sizes="(min-width: 1024px) 760px, 100vw" />
              </div>
            </li>
          ))}
        </ul>
        <p className="po-note">{text.shotsNote}</p>
      </div>
    </section>
  );
}
