// Las seis tarjetas de Funciones, cada una con un recorte real de la pantalla de la que habla
import { landingLaneText } from '@/i18n/lanes/landing';
import { Shot } from './Shot';
import type { ShotName } from './shots';

const text = landingLaneText.pregrado;

type CardKey = keyof typeof text.tools.cards;
const CARDS: readonly [CardKey, ShotName][] = [
  ['lesson', 'corte-temario'],
  ['minuteNotes', 'corte-notas-minuto'],
  ['noteCards', 'corte-tarjeta-desde-nota'],
  ['review', 'corte-repaso'],
  ['quiz', 'corte-cuestionario'],
  ['progress', 'corte-progreso'],
];

export function ToolCards() {
  return (
    <>
      <ul aria-label={text.tools.cardsLabel} className="po-cards">
        {CARDS.map(([key, shot]) => (
          <li key={key}>
            <article className="po-card po-cards__item" aria-labelledby={`funcion-${key}`}>
              <h3 id={`funcion-${key}`} className="po-h3">
                {text.tools.cards[key].title}
              </h3>
              <p className="po-text">{text.tools.cards[key].text}</p>
              <div className="po-stage">
                <Shot name={shot} />
              </div>
            </article>
          </li>
        ))}
      </ul>
      <p className="po-note">{text.shotsNote}</p>
    </>
  );
}
