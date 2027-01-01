// Los cuatro momentos de estudio. A un lado el recorte de la pantalla y al otro los momentos, para elegir
import { landingLaneText } from '@/i18n/lanes/landing';
import { SectionHead } from './SectionHead';
import { Shot } from './Shot';
import type { ShotName } from './shots';

const text = landingLaneText.pregrado.moments;

type MomentKey = keyof typeof text.items;
const MOMENTS: readonly [MomentKey, ShotName][] = [
  ['class', 'corte-notas-minuto'],
  ['review', 'corte-repaso'],
  ['decks', 'corte-mazos'],
  ['exam', 'corte-cuestionario'],
];

export function StudyMoments() {
  return (
    <section aria-labelledby="momentos-titulo" className="po-moments">
      <SectionHead id="momentos-titulo" title={text.title} level={3} />
      <ul className="po-moments__list">
        {MOMENTS.map(([key, shot]) => (
          <li key={key}>
            <h4 className="po-h3">{text.items[key].title}</h4>
            <p className="po-text">{text.items[key].text}</p>
            <div className="po-stage">
              <Shot name={shot} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
