// La composición del héroe, la clase como centro (rediseño de Ricardo del 13 de diciembre de 2026). Un marco con el
// video a la izquierda y la nota del alumno a la derecha y, debajo, una tarjeta de repaso con sus cuatro botones. Es
// HTML y CSS con datos de ejemplo y la leyenda de ilustración visible (todo dato simulado va marcado). Para poner
// capturas reales basta con cambiar el contenido de .lm-stage__art por una <img> con su alt, y conservar el
// figcaption si la captura todavía no es real. Todo el texto vive en src/i18n/lanes/landing.ts
import type { CSSProperties } from 'react';
import logoUrl from '@/assets/brand/studiare-logo.png';
import { landingLaneText } from '@/i18n/lanes/landing';

const art = landingLaneText.pregrado.classArt;

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;
const mark = { backgroundImage: `url(${logoUrl})` } as CSSProperties;

export function ClassComposition() {
  return (
    <figure className="lm-stage" aria-label={art.label}>
      <div className="lm-stage__art" aria-hidden>
        <div className="lm-stage__frame" style={delay(80)}>
          <div className="lm-stage__video">
            <span className="ld-mark lm-stage__mark" style={mark} />
            <div className="lm-stage__bar">
              <span className="lm-stage__title">{art.lessonTitle}</span>
              <span className="lm-stage__time">
                {art.lessonTime} / {art.lessonLength}
              </span>
              <span className="lm-stage__track">
                <span className="lm-stage__fill" />
              </span>
            </div>
          </div>
          <div className="lm-stage__note">
            <p className="lm-stage__head">{art.noteBox.label}</p>
            <p className="lm-stage__minute">{art.noteBox.minute}</p>
            <p className="lm-stage__text">{art.noteBox.text}</p>
            <span className="lm-stage__pill">{art.noteBox.action}</span>
          </div>
        </div>
        <div className="lm-stage__card" style={delay(380)}>
          <p className="lm-stage__question">{art.card.question}</p>
          <div className="lm-stage__actions">
            {art.card.actions.map(([action, tone]) => (
              <span key={action} data-tone={tone}>
                {action}
              </span>
            ))}
          </div>
        </div>
      </div>
      <figcaption className="lm-note">{art.note}</figcaption>
    </figure>
  );
}
