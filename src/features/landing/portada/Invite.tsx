// Invita y gana créditos, a todo lo ancho en pastel. Solo se monta con la bandera referralRewards (la decide
// PregradoLanding). Qué ganas y el único botón, un ejemplo del saldo con su etiqueta, los tres pasos unidos por una línea y
// las condiciones. Las reglas son las acordadas en docs/PLAN_PREGRADO.md y aquí solo se dicen
import { Share2, UserPlus, WalletCards } from 'lucide-react';
import { Link } from 'react-router';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { SectionHead } from './SectionHead';
import { SECTION_IDS } from './sections';

const text = landingLaneText.pregrado.referral;
const STEP_ICONS = [Share2, UserPlus, WalletCards] as const;

/** El saldo del ejemplo, con la cifra aparte de su palabra para poder darle tamaño */
const [balance, ...unit] = text.mock.balance.split(' ');

export function Invite() {
  return (
    <section
      id={SECTION_IDS.invite}
      aria-labelledby="invita-titulo"
      className="po-section po-section--tight po-invite"
    >
      <div className="po-container">
        <div className="po-invite__top">
          <SectionHead id="invita-titulo" title={text.title} intro={text.intro} align="start">
            <Link to={accessLaneText.paths.signUp} className="po-btn po-btn--main po-invite__cta">
              {text.cta}
            </Link>
          </SectionHead>
          <div>
            <figure className="po-card po-invite__balance" aria-label={text.mock.label}>
              <div aria-hidden>
                <p className="po-invite__heading">{text.mock.heading}</p>
                <p className="po-invite__total">
                  <strong>{balance}</strong> {unit.join(' ')}
                </p>
                <ul>
                  {text.mock.rows.map(([concept, amount, status], index) => (
                    <li key={concept} data-ready={index === 0}>
                      <span>
                        {concept}
                        <small>{status}</small>
                      </span>
                      <b>{amount}</b>
                    </li>
                  ))}
                </ul>
              </div>
            </figure>
            <p className="po-note">{text.mock.note}</p>
          </div>
        </div>
        <ol className="po-invite__steps">
          {text.steps.map(([title, description], index) => {
            const Icon = STEP_ICONS[index] ?? Share2;
            return (
              <li key={title}>
                <Icon aria-hidden />
                <h3 className="po-h3">{title}</h3>
                <p className="po-text">{description}</p>
              </li>
            );
          })}
        </ol>
        <p className="po-note po-invite__rules">{text.rules}</p>
      </div>
    </section>
  );
}
