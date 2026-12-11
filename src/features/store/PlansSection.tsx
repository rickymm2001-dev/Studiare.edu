// Planes Pro y Ultra (claves plus y pro) en la tienda (B3). Con la bandera coursePlans apagada no pinta nada ni pide nada. Los precios
// salen de la base. El botón abre el pago de Stripe, solo con tarjeta
import { useState } from 'react';
import { Link } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { PlanBilling, PlanOffer } from '@/data/commerce/coursePlans';
import { accessLaneText } from '@/i18n/lanes/access';
import { plansLaneText } from '@/i18n/lanes/plans';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { LoadingState } from '@/ui/states/states';
import {
  defaultLoadPlanOffers,
  defaultStartPlanCheckout,
  type LoadPlanOffers,
  type StartPlanCheckout,
} from './loaders';
import { LoadFailed } from './parts';
import { useLoaded } from './useLoaded';

const text = plansLaneText.store;

export interface PlansSectionProps {
  loadPlanOffers?: LoadPlanOffers;
  startPlanCheckout?: StartPlanCheckout;
  /** Se pasa en pruebas. Por omisión lee la bandera coursePlans */
  enabled?: () => boolean;
  /** Abre la dirección de pago. Se cambia en pruebas */
  go?: (url: string) => void;
}

const defaultGo = (url: string) => {
  window.location.assign(url);
};
const BILLINGS: readonly PlanBilling[] = ['month', 'year'];

function PlanCard({
  offer,
  start,
  go,
}: {
  offer: PlanOffer;
  start: StartPlanCheckout;
  go: (url: string) => void;
}) {
  const [busy, setBusy] = useState<PlanBilling | null>(null);
  const [failure, setFailure] = useState<keyof typeof text.failures | null>(null);
  const copy = text.plans[offer.plan];
  const titleId = `plan-${offer.plan}`;

  const subscribe = async (billing: PlanBilling) => {
    setBusy(billing);
    setFailure(null);
    const result = await start(offer.productId, billing).catch(() => ({
      ok: false as const,
      reason: 'failed' as const,
    }));
    if (result.ok) {
      go(result.url);
      return;
    }
    setBusy(null);
    setFailure(result.reason);
  };

  return (
    <Card aria-labelledby={titleId} className="flex h-full flex-col gap-3">
      <CardHeader>
        <CardTitle id={titleId}>{copy.name}</CardTitle>
        <CardDescription>{copy.summary}</CardDescription>
      </CardHeader>
      <div className="mt-auto flex flex-col gap-3">
        {BILLINGS.map((billing) => {
          const price = offer.prices[billing];
          if (price === undefined) return null;
          const label = t.billing.price(price);
          return (
            <div key={billing} className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-fg">
                {billing === 'month' ? text.perMonth(label) : text.perYear(label)}
              </p>
              <Button
                variant="secondary"
                disabled={busy !== null}
                aria-label={text.subscribe(copy.name, text.billing[billing])}
                onClick={() => void subscribe(billing)}
              >
                {busy === billing ? text.opening : text.subscribeShort}
              </Button>
            </div>
          );
        })}
        {failure ? (
          <p role="alert" className="text-sm text-danger">
            {text.failures[failure]}{' '}
            {failure === 'unauthorized' ? (
              <Link to={accessLaneText.paths.signIn} className="underline">
                {text.signIn}
              </Link>
            ) : null}
          </p>
        ) : null}
      </div>
    </Card>
  );
}

function PlansBody({
  load,
  start,
  go,
}: {
  load: LoadPlanOffers;
  start: StartPlanCheckout;
  go: (url: string) => void;
}) {
  const { state, retry } = useLoaded(load);
  if (state.status === 'loading') return <LoadingState label={text.loading} />;
  if (state.status === 'error' || !state.value.ok) {
    return <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />;
  }
  // Sin planes con precio no se pinta nada, para no prometer lo que no se puede comprar
  if (state.value.offers.length === 0) return null;
  return (
    <section aria-labelledby="planes-titulo" className="flex flex-col gap-3">
      <div>
        <h2 id="planes-titulo" className="text-lg font-bold text-fg">
          {text.title}
        </h2>
        <p className="text-sm text-fg-muted">{text.intro}</p>
      </div>
      <ul aria-label={text.regionLabel} className="grid list-none gap-4 p-0 sm:grid-cols-2">
        {state.value.offers.map((offer) => (
          <li key={offer.productId}>
            <PlanCard offer={offer} start={start} go={go} />
          </li>
        ))}
      </ul>
      <p className="text-sm text-fg-muted">
        {text.renewal} {text.taxIncluded}
      </p>
    </section>
  );
}

export function PlansSection({
  loadPlanOffers = defaultLoadPlanOffers,
  startPlanCheckout = defaultStartPlanCheckout,
  enabled = () => isFeatureEnabled('coursePlans'),
  go = defaultGo,
}: PlansSectionProps) {
  if (!enabled()) return null;
  return <PlansBody load={loadPlanOffers} start={startPlanCheckout} go={go} />;
}
