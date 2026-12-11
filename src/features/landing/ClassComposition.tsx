// La composición del héroe, la clase como centro. Un marco de video con su temario a un lado y, debajo, una tarjeta de
// repaso y una nota. Es HTML y CSS con datos de ejemplo y la leyenda de ilustración visible (todo dato simulado va
// marcado). Para poner las capturas reales basta con cambiar el contenido de .lm-stage__art por una <img> con su
// alt, y conservar el figcaption si la captura todavía no es real. Todo el texto vive en src/i18n/lanes/landing.ts
import { Check, Play } from 'lucide-react';
import type { CSSProperties } from 'react';
import { landingLaneText } from '@/i18n/lanes/landing';

const art = landingLaneText.pregrado.classArt;

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;

export function ClassComposition() {
  return (
    <figure className="lm-stage" aria-label={art.label}>
      <div className="lm-stage__art" aria-hidden>
        <div className="lm-stage__frame" style={delay(80)}>
          <div className="lm-stage__video">
            <span className="lm-stage__play">
              <Play />
            </span>
            <div className="lm-stage__bar">
              <span className="lm-stage__title">{art.lessonTitle}</span>
              <span className="lm-stage__track">
                <span className="lm-stage__fill" />
              </span>
              <span className="lm-stage__time">
                {art.lessonTime} / {art.lessonLength}
              </span>
            </div>
          </div>
          <div className="lm-stage__syllabus">
            <p className="lm-stage__head">{art.syllabusTitle}</p>
            <ol>
              {art.syllabus.map(([name, state]) => (
                <li key={name} data-state={state}>
                  <span className="lm-stage__dot">{state === 'done' ? <Check /> : null}</span>
                  <span>{name}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
        <div className="lm-stage__extras">
          <div className="lm-stage__note" style={delay(380)}>
            <p className="lm-stage__head">{art.noteBox.label}</p>
            <p className="lm-stage__minute">{art.noteBox.minute}</p>
            <p className="lm-stage__text">{art.noteBox.text}</p>
            <span className="lm-stage__pill">{art.noteBox.action}</span>
          </div>
          <div className="lm-stage__card" style={delay(560)}>
            <p className="lm-stage__head">
              {art.card.label}
              <span className="lm-stage__due">{art.card.due}</span>
            </p>
            <p className="lm-stage__question">{art.card.question}</p>
            <p className="lm-stage__answer">{art.card.answer}</p>
            <div className="lm-stage__actions">
              {art.card.actions.map((action) => (
                <span key={action}>{action}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
      <figcaption className="lm-note">{art.note}</figcaption>
    </figure>
  );
}
