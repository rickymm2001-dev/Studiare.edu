// Invita y gana créditos. Solo se pinta con la bandera referralRewards prendida (la decide PregradoLanding), porque los
// créditos (bloque E3 de docs/PLAN_PREGRADO.md) todavía no existen y la portada solo promete lo que ya se puede usar.
// A la izquierda qué ganas y el botón, a la derecha una maqueta con datos de ejemplo y abajo los tres pasos. Las reglas
// son las acordadas en el plan. Cuando E3 exista, las cifras deben llegar del servidor. Texto en src/i18n/lanes/landing.ts
import { ArrowRight, Share2, UserPlus, WalletCards } from 'lucide-react';
import { Link } from 'react-router';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';

const text = landingLaneText.pregrado.referral;
const STEP_ICONS = [Share2, UserPlus, WalletCards] as const;

export function ReferralSection({ paper }: { paper: boolean }) {
  return (
    <section
      id="invita"
      aria-labelledby="invita-titulo"
      className={`lm-section ${paper ? 'lm-section--paper' : ''}`}
    >
      <div className="ld-container">
        <div className="lm-split lm-split--referral">
          <div>
            <h2 id="invita-titulo" className="lm-title">
              {text.title}
            </h2>
            <p className="lm-lead">{text.intro}</p>
            <Link
              to={accessLaneText.paths.signUp}
              className="ld-btn ld-btn--navy ld-btn--lg lm-btn-main lm-referral__cta"
            >
              {text.cta}
              <ArrowRight aria-hidden className="lm-btn-main__arrow size-5" />
            </Link>
          </div>
          <div>
            <figure className="lm-mock" aria-label={text.mock.label}>
              <div className="lm-mock__body lm-referral__card" aria-hidden>
                <p className="lm-mock__head">{text.mock.heading}</p>
                <p className="lm-referral__balance">{text.mock.balance}</p>
                <ul className="lm-mock__rows">
                  {text.mock.rows.map(([concept, amount, status], index) => (
                    <li key={concept} data-today={index === 0 ? '' : undefined}>
                      <span>{concept}</span>
                      <span className="lm-mock__when">
                        {amount}
                        <br />
                        {status}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </figure>
            <p className="lm-note lm-referral__note">{text.mock.note}</p>
          </div>
        </div>
        <ol className="lm-includes">
          {text.steps.map(([title, description], index) => {
            const Icon = STEP_ICONS[index] ?? Share2;
            return (
              <li key={title}>
                <span className="lm-includes__icon" aria-hidden>
                  <Icon />
                </span>
                <h3>{title}</h3>
                <p>{description}</p>
              </li>
            );
          })}
        </ol>
        <p className="lm-note lm-referral__rules">{text.rules}</p>
      </div>
    </section>
  );
}
