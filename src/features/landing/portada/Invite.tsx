// Invita y gana créditos. Solo se monta con la bandera referralRewards (la decide PregradoLanding). Qué ganas y el botón, un
// ejemplo del saldo con su etiqueta, los tres pasos y las condiciones. Las reglas son las acordadas en docs/PLAN_PREGRADO.md
// y aquí solo se dicen
import { Share2, UserPlus, WalletCards } from 'lucide-react';
import { Link } from 'react-router';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { SectionHead } from './SectionHead';
import { SECTION_IDS } from './sections';

const text = landingLaneText.pregrado.referral;
const STEP_ICONS = [Share2, UserPlus, WalletCards] as const;

export function Invite() {
  return (
    <section id={SECTION_IDS.invite} aria-labelledby="invita-titulo" className="po-section">
      <div className="po-container">
        <div className="po-stage po-invite">
          <SectionHead id="invita-titulo" title={text.title} intro={text.intro} align="start">
            <Link to={accessLaneText.paths.signUp} className="po-btn po-btn--main">
              {text.cta}
            </Link>
          </SectionHead>
          <div>
            <figure className="po-card po-invite__balance" aria-label={text.mock.label}>
              <div aria-hidden>
                <p>{text.mock.heading}</p>
                <p className="po-h3">{text.mock.balance}</p>
                <ul>
                  {text.mock.rows.map(([concept, amount, status]) => (
                    <li key={concept}>
                      <span>{concept}</span> <span>{amount}</span> <span>{status}</span>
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
        <p className="po-note">{text.rules}</p>
      </div>
    </section>
  );
}
