// Planes de la portada. Solo se pinta con la bandera coursePlans prendida (la decide PregradoLanding). Tres columnas,
// Pro, Max y Ultra, con lo que abre cada una y el precio que se lee de la base, nunca escrito aquí. Pro es el plan
// que la base llama plus y Ultra el que llama pro (replanteo del 10 de diciembre de 2026). Max es premium, que la
// lectura de planes todavía no trae, y mientras tanto dice que el precio llega pronto. Sin precio o con un fallo la
// columna sigue explicando lo que abre, y el botón lleva a crear la cuenta. Pagar vive en la tienda, dentro de la app
import { Check } from 'lucide-react';
import { Link } from 'react-router';
import type { PlanOffer } from '@/data/commerce/coursePlans';
import { useLoaded } from '@/features/store/useLoaded';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import type { LoadLandingPlans } from './landingData';
import { SectionHead } from './portada/SectionHead';

const copy = landingLaneText.pregrado.plans;

type TierKey = keyof typeof copy.tiers;
const TIERS: readonly TierKey[] = ['pro', 'max', 'ultra'];
/** El nombre que la base le da a cada plan, que es el de antes del replanteo */
const DB_PLAN: Record<TierKey, string> = { pro: 'plus', max: 'premium', ultra: 'pro' };

type Status = 'loading' | 'error' | 'ready';

function Price({ offer, status }: { offer: PlanOffer | undefined; status: Status }) {
  if (status === 'loading') return <p className="po-plan__pending">{copy.loading}</p>;
  const month = offer?.prices.month;
  const year = offer?.prices.year;
  if (month === undefined && year === undefined) {
    return <p className="po-plan__pending">{copy.pricePending}</p>;
  }
  return (
    <div className="po-plan__prices">
      {month !== undefined ? (
        <p className="po-plan__price">{copy.perMonth(t.billing.price(month))}</p>
      ) : null}
      {year !== undefined ? (
        <p className={month !== undefined ? 'po-plan__alt' : 'po-plan__price'}>
          {copy.perYear(t.billing.price(year))}
        </p>
      ) : null}
    </div>
  );
}

export function LandingPlans({ load }: { load: LoadLandingPlans }) {
  const { state, retry } = useLoaded(load);
  const offers = state.status === 'ready' ? state.value : [];
  return (
    <section id="planes" aria-labelledby="planes-titulo" className="po-section po-section--tight">
      <div className="po-container">
        <SectionHead id="planes-titulo" title={copy.title} intro={copy.intro} />
        <ul aria-label={copy.regionLabel} className="po-plans">
          {TIERS.map((key) => {
            const tier = copy.tiers[key];
            return (
              <li key={key}>
                <article
                  className="po-card po-plan"
                  data-plan={key}
                  aria-labelledby={`plan-${key}`}
                >
                  <h3 id={`plan-${key}`} className="po-h3">
                    {tier.name}
                  </h3>
                  <p className="po-text">{tier.summary}</p>
                  <Price
                    offer={offers.find((offer) => offer.plan === DB_PLAN[key])}
                    status={state.status}
                  />
                  <ul className="po-plan__items">
                    {tier.items.map((item) => (
                      <li key={item}>
                        <Check aria-hidden />
                        {item}
                      </li>
                    ))}
                  </ul>
                  <Link
                    to={accessLaneText.paths.signUp}
                    aria-label={copy.choose(tier.name)}
                    className="po-btn po-btn--ghost po-btn--sm"
                  >
                    {copy.chooseShort}
                  </Link>
                </article>
              </li>
            );
          })}
        </ul>
        {state.status === 'error' ? (
          <p role="alert" className="po-note">
            {copy.errorBody}{' '}
            <button type="button" className="po-link" onClick={retry}>
              {copy.retry}
            </button>
          </p>
        ) : (
          <p className="po-note">{copy.taxIncluded}</p>
        )}
      </div>
    </section>
  );
}
