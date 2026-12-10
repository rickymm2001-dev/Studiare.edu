// Mi suscripción en Mis cursos (B3). Con la bandera coursePlans apagada no pinta nada ni pide nada. Muestra el
// plan, la renovación o el fin, y Administrar abre el portal de Stripe para cambiar la tarjeta o cancelar
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { MyPlanSubscription } from '@/data/commerce/coursePlans';
import { longDate } from '@/features/billing/planState';
import { plansLaneText } from '@/i18n/lanes/plans';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import {
  defaultLoadMyPlan,
  defaultOpenPlanPortal,
  type LoadMyPlan,
  type OpenPlanPortal,
} from './loaders';
import { storePath } from './paths';
import { useLoaded } from './useLoaded';

const text = plansLaneText.mine;

export interface MySubscriptionSectionProps {
  loadMyPlan?: LoadMyPlan;
  openPlanPortal?: OpenPlanPortal;
  enabled?: () => boolean;
  go?: (url: string) => void;
}

const defaultGo = (url: string) => {
  window.location.assign(url);
};

function statusLine(sub: MyPlanSubscription): string {
  if (sub.status === 'ended') {
    return sub.endedAt ? text.ended(longDate(sub.endedAt)) : text.endedNoDate;
  }
  // Con un cobro fallido solo cuenta el acceso que sigue vigente. La fecha del periodo ya no dice nada del acceso
  if (sub.status === 'past_due') {
    return sub.accessUntil ? text.pastDue(longDate(sub.accessUntil)) : text.pastDueNoAccess;
  }
  if (!sub.periodEnd) return '';
  return sub.cancelAtPeriodEnd
    ? text.endsOn(longDate(sub.periodEnd))
    : text.renews(longDate(sub.periodEnd));
}

function Body({
  load,
  portal,
  go,
}: {
  load: LoadMyPlan;
  portal: OpenPlanPortal;
  go: (url: string) => void;
}) {
  const { state } = useLoaded(load);
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<keyof typeof text.portalFailures | null>(null);
  const back = params.get('suscripcion');

  if (state.status !== 'ready' || !state.value.ok) return null;
  const sub = state.value.subscription;
  const note =
    back === 'ok' && sub === null
      ? text.pendingNote
      : back === 'cancelado'
        ? text.cancelledNote
        : null;
  if (sub === null && note === null) return null;

  const manage = async () => {
    setBusy(true);
    setFailure(null);
    const result = await portal().catch(() => ({ ok: false as const, reason: 'failed' as const }));
    if (result.ok) {
      go(result.url);
      return;
    }
    setBusy(false);
    setFailure(result.reason);
  };

  return (
    <section aria-label={text.regionLabel} className="flex flex-col gap-3">
      {note ? (
        <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm text-fg">
          {note}
        </p>
      ) : null}
      {sub ? (
        <Card lift={false} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>{text.title}</CardTitle>
            <Badge variant={sub.status === 'active' ? 'success' : 'warning'}>
              {text.statuses[sub.status]}
            </Badge>
          </div>
          <p className="font-semibold text-fg">{text.planName(text.plans[sub.plan])}</p>
          <p className="text-sm text-fg-muted">{statusLine(sub)}</p>
          {sub.status === 'ended' ? (
            <Button asChild variant="secondary" className="self-start">
              <Link to={storePath}>{text.resubscribe}</Link>
            </Button>
          ) : (
            <>
              <p className="text-sm text-fg-muted">{text.manageHint}</p>
              <Button
                variant="secondary"
                className="self-start"
                disabled={busy}
                onClick={() => void manage()}
              >
                {busy ? text.managing : text.manage}
              </Button>
            </>
          )}
          {failure ? (
            <p role="alert" className="text-sm text-danger">
              {text.portalFailures[failure]}
            </p>
          ) : null}
        </Card>
      ) : null}
    </section>
  );
}

export function MySubscriptionSection({
  loadMyPlan = defaultLoadMyPlan,
  openPlanPortal = defaultOpenPlanPortal,
  enabled = () => isFeatureEnabled('coursePlans'),
  go = defaultGo,
}: MySubscriptionSectionProps) {
  if (!enabled()) return null;
  return <Body load={loadMyPlan} portal={openPlanPortal} go={go} />;
}
