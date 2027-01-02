// Invitar (E1). Lo primero que se lee es que invitar da créditos para más cursos, junto al enlace personal con sus botones
// de copiar y compartir. A un lado el saldo, y debajo cómo se ganan y cuántas personas se registraron, solo el número, sin
// nombres ni correos. La promesa de los créditos sale con la regla que manda el servidor (my_credits) y solo si aplica.
// Mientras esa regla no llega, o si no se pudo leer, el enlace sale solo, con sus botones y sin promesa, y se puede
// reintentar. Con los créditos apagados, o para un promotor vigente, que gana comisión y no créditos, tampoco hay promesa,
// igual que en el menú (useInviteWithoutCredits.ts). El enlace y el número salen de my_referral_link, que lo crea la primera
// vez. Solo existe en pregrado
import { Check, Copy, Share2, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { useAccess } from '@/app/accessState';
import { useCloud, type CloudState } from '@/app/cloudState';
import type { MyReferralLink } from '@/data/attribution/attribution';
import {
  fetchMyCommissions,
  MY_COMMISSIONS_PAGE,
  type MyCommissions,
} from '@/data/attribution/myCommissions';
import { fetchMyCredits, MY_CREDITS_PAGE, type MyCredits } from '@/data/attribution/myCredits';
import { inviteLinkHere, loadMyReferralLinkClaiming } from '@/data/attribution/pendingInvite';
import { getCloud } from '@/data/cloud/client';
import { browserLinkShareDeps, type LinkShareDeps } from '@/features/party/referralLink';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { Button } from '@/ui/components/button';
import { cn } from '@/ui/cn';
import { Card, CardTitle } from '@/ui/components/card';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { HowCreditsWork } from './HowCreditsWork';
import { MyCommissionsCard, type LoadMyCommissions } from './MyCommissionsCard';
import { MyCreditsCard, type LoadMyCredits } from './MyCreditsCard';

const text = referralsLaneText.invite;
const earn = referralsLaneText.nudge;

type Loaded =
  { status: 'loading' } | { status: 'failed' } | { status: 'ready'; link: MyReferralLink };

/** Lo que va junto al enlace y no lo detiene. undefined mientras contesta y null si no se pudo leer */
interface Rest {
  credits?: MyCredits | null;
  commissions?: MyCommissions | null;
}

type Enabled = Extract<MyCredits, { enabled: true }>;

/** Lo que gana quien invita, o null si no hay nada que prometer. Sin saber si es promotor tampoco se promete */
function earningRules({ credits, commissions }: Rest): Enabled['rules'] | null {
  if (!credits?.enabled || credits.rules.percent <= 0) return null;
  if (!commissions || (commissions.promoter && commissions.active)) return null;
  return credits.rules;
}

export interface InviteScreenProps {
  /** Para las pruebas. Por omisión lee la nube */
  load?: () => Promise<MyReferralLink | null>;
  shareDeps?: LinkShareDeps;
  /** Para las pruebas. Mis comisiones, que solo se muestra si la cuenta es promotor. Por omisión lee la nube */
  loadCommissions?: LoadMyCommissions;
  /** Para las pruebas. Mis créditos, que solo se muestra si el servidor los tiene prendidos. Por omisión lee la nube */
  loadCredits?: LoadMyCredits;
}

const defaultLoad = async (): Promise<MyReferralLink | null> => {
  const cloud = getCloud();
  return cloud ? loadMyReferralLinkClaiming(cloud) : null;
};
// Sin la nube no hay nada que leer ni que fallar, y sus tarjetas no se muestran
const defaultLoadCredits: LoadMyCredits = async (count) => {
  const cloud = getCloud();
  return cloud ? fetchMyCredits(cloud, count) : { enabled: false };
};
const defaultLoadCommissions: LoadMyCommissions = async (count) => {
  const cloud = getCloud();
  return cloud ? fetchMyCommissions(cloud, count) : { promoter: false };
};

export function InviteScreen({
  load = defaultLoad,
  shareDeps,
  loadCommissions = defaultLoadCommissions,
  loadCredits = defaultLoadCredits,
}: InviteScreenProps) {
  const cloud = useCloud((store) => store.state);
  const linked = cloud.status === 'linked';
  // El fallo que ya se está volviendo a revisar. Cuando la nube contesta, bien o mal, su estado ya es otro
  const [rechecking, setRechecking] = useState<CloudState | null>(null);
  const [state, setState] = useState<Loaded>({ status: 'loading' });
  const [rest, setRest] = useState<Rest>({});
  const [tick, setTick] = useState(0);
  const [restTick, setRestTick] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!linked) return;
    let stopped = false;
    void load().then((link) => {
      if (!stopped) setState(link ? { status: 'ready', link } : { status: 'failed' });
    });
    return () => {
      stopped = true;
    };
  }, [linked, load, tick]);

  // Aparte del enlace, que sale en cuanto llega. Estas dos llegan juntas, porque una sola no alcanza para prometer
  useEffect(() => {
    if (!linked) return;
    let stopped = false;
    void Promise.all([loadCredits(MY_CREDITS_PAGE), loadCommissions(MY_COMMISSIONS_PAGE)]).then(
      ([credits, commissions]) => {
        if (stopped) return;
        setRetrying(false);
        setRest({ credits, commissions });
      },
    );
    return () => {
      stopped = true;
    };
  }, [linked, loadCredits, loadCommissions, tick, restTick]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setTick((value) => value + 1);
  }, []);

  // La cuenta no se pudo revisar. El puente de la nube lo intenta otra vez, y si ni siquiera se bajó hay que recargar
  const reconnect = () => {
    const { recheck } = useAccess.getState();
    setRechecking(cloud);
    if (recheck) recheck();
    else window.location.reload();
  };

  const deps = shareDeps ?? browserLinkShareDeps();
  const copy = async (url: string) => {
    try {
      await deps.copy(url);
      setMessage(text.copied);
    } catch {
      setMessage(text.copyFailed);
    }
  };
  const share = async (url: string) => {
    if (!deps.share) return copy(url);
    try {
      await deps.share({ title: text.shareTitle, text: text.shareText, url });
      setMessage(text.shared);
    } catch (error) {
      // Cancelar no es un error y no copia nada. Otro fallo del menú cae al respaldo de copiar
      if (!(error instanceof DOMException && error.name === 'AbortError')) await copy(url);
    }
  };

  let body;
  if (cloud.status === 'checking' || (cloud.status === 'error' && cloud === rechecking)) {
    body = <LoadingState label={text.loading} />;
  } else if (cloud.status === 'error') {
    body = <ErrorState title={text.errorTitle} description={text.errorBody} onRetry={reconnect} />;
  } else if (!linked) {
    body = <p className="text-sm text-fg-muted">{text.needsAccount}</p>;
  } else if (state.status === 'loading') {
    body = <LoadingState label={text.loading} />;
  } else if (state.status === 'failed') {
    body = <ErrorState title={text.errorTitle} description={text.errorBody} onRetry={retry} />;
  } else {
    const url = inviteLinkHere(state.link.token);
    const count = state.link.registered;
    const { credits, commissions } = rest;
    const rules = earningRules(rest);
    // Un promotor no gana créditos, pero si los tuvo antes conserva su saldo a la vista
    const showCredits = credits?.enabled === true && (rules !== null || credits.total > 0);
    body = (
      // La columna del teléfono también va con tope. Sin él, el enlace en un solo renglón la ensancha y todo se corta
      <div
        className={cn(
          'grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_25rem]',
          !rules && 'items-start',
        )}
      >
        <Card tone="soft" aria-labelledby="invitar-enlace" className="flex flex-col gap-4 sm:p-7">
          <div className="flex flex-col gap-2">
            <CardTitle
              as="h2"
              id="invitar-enlace"
              className="text-4xl text-balance text-heading sm:text-5xl"
            >
              {rules ? earn.title : text.linkLabel}
            </CardTitle>
            <p className="m-0 max-w-[60ch] text-lg leading-relaxed">
              {rules ? earn.body(rules.percent) : text.description}
            </p>
          </div>
          {/* Compartir va junto al enlace y baja a su renglón cuando no caben los dos */}
          <div className="mt-auto flex flex-wrap items-center gap-3">
            <div className="flex min-w-0 flex-1 basis-full flex-col gap-3 rounded-lg border border-line bg-surface p-3 sm:basis-[26rem] sm:flex-row sm:items-center sm:rounded-full sm:py-1.5 sm:pr-1.5 sm:pl-5">
              <p
                className="m-0 min-w-0 flex-1 truncate text-lg font-semibold select-all"
                title={url}
                data-testid="invite-link"
              >
                {url}
              </p>
              <Button
                onClick={() => {
                  void copy(url);
                }}
              >
                {message === text.copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                {text.copy}
              </Button>
            </div>
            <Button
              variant="light"
              className="max-sm:w-full"
              onClick={() => {
                void share(url);
              }}
            >
              <Share2 aria-hidden />
              {text.share}
            </Button>
          </div>
          {/* Vacío no ocupa lugar, pero la región siempre está para el lector de pantalla */}
          <p role="status" className="m-0 text-base font-semibold empty:-mt-4">
            {message}
          </p>
          {/* No dice qué faltó, para no anunciar créditos ni comisiones a quien tal vez no los gana */}
          {credits === null || commissions === null ? (
            <div className="flex flex-wrap items-center gap-x-3 text-base text-fg-muted">
              <p role="status" className="m-0">
                {retrying ? text.restLoading : text.restFailed}
              </p>
              <Button
                variant="link"
                className="px-0"
                onClick={() => {
                  setRetrying(true);
                  setRestTick((value) => value + 1);
                }}
              >
                {text.retry}
              </Button>
            </div>
          ) : null}
        </Card>
        {showCredits ? <MyCreditsCard load={loadCredits} first={credits} /> : null}
        {rules ? (
          <HowCreditsWork percent={rules.percent} availableAfterDays={rules.availableAfterDays} />
        ) : null}
        {/* Sin los tres pasos queda solo en su renglón y lo ocupa entero */}
        <Card
          aria-labelledby="invitar-registrados"
          className={cn(!rules && showCredits && 'xl:col-span-full')}
        >
          <CardTitle as="h2" id="invitar-registrados" className="text-xl">
            {text.registeredTitle}
          </CardTitle>
          <div className="mt-3 flex items-center gap-3.5">
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-ink"
            >
              <Users strokeWidth={1.75} className="size-5" />
            </span>
            <p className="m-0 text-lg font-semibold" data-testid="invite-count">
              {count === 0 ? text.registeredNone : text.registered(count)}
            </p>
          </div>
          <p className="mt-3 mb-0 text-base leading-relaxed text-fg-muted">{text.privacy}</p>
        </Card>
        {commissions ? (
          <MyCommissionsCard
            load={loadCommissions}
            first={commissions}
            className="xl:col-span-full"
          />
        ) : null}
      </div>
    );
  }

  return (
    <>
      <ScreenHeader title={text.title} />
      {body}
    </>
  );
}
