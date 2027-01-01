// Las seis tarjetas de Funciones, cada una con un recorte real de la pantalla de la que habla. El encuadre de cada recorte,
// qué parte se ve y a qué tamaño, vive en portada-funciones.css con data-view. En el teléfono el repaso usa la captura del
// teléfono, porque los cuatro botones del recorte grande quedarían ilegibles. Ahí las seis van en una fila que se desliza
// con el dedo, con la siguiente asomada, y con teclado se recorre con las flechas
import { landingLaneText } from '@/i18n/lanes/landing';
import { useMedia } from './hooks';
import { Shot } from './Shot';
import type { ShotName } from './shots';

const text = landingLaneText.pregrado;

type CardKey = keyof typeof text.tools.cards;
const CARDS: readonly { key: CardKey; shot: ShotName; phone?: ShotName }[] = [
  { key: 'lesson', shot: 'corte-temario' },
  { key: 'minuteNotes', shot: 'corte-notas-minuto' },
  { key: 'noteCards', shot: 'corte-tarjeta-desde-nota' },
  { key: 'review', shot: 'corte-repaso', phone: 'corte-repaso-tel' },
  { key: 'quiz', shot: 'corte-cuestionario' },
  { key: 'progress', shot: 'corte-progreso' },
];

export function ToolCards() {
  const sliding = useMedia('(max-width: 639.98px)');
  return (
    <>
      <ul
        aria-label={text.tools.cardsLabel}
        className="po-cards"
        tabIndex={sliding ? 0 : undefined}
      >
        {CARDS.map(({ key, shot, phone }) => (
          <li key={key} data-card={key}>
            <article className="po-card po-cards__item" aria-labelledby={`funcion-${key}`}>
              <div className="po-cards__copy">
                <h3 id={`funcion-${key}`} className="po-h3">
                  {text.tools.cards[key].title}
                </h3>
                <p className="po-text">{text.tools.cards[key].text}</p>
              </div>
              <div className="po-cards__stage">
                <div className="po-cards__view" data-view={key}>
                  <Shot name={shot} className={phone ? 'po-cards__wide' : undefined} />
                  {phone ? <Shot name={phone} sizes="350px" className="po-cards__phone" /> : null}
                </div>
              </div>
            </article>
          </li>
        ))}
      </ul>
      <p className="po-note po-cards__note">{text.shotsNote}</p>
    </>
  );
}
