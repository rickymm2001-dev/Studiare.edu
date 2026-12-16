// Invitar (E1). El enlace personal del alumno con botones de copiar y compartir, y cuántas personas se registraron con
// él. Solo el número, sin nombres ni correos. Debajo van sus créditos, si ya están prendidos. El enlace y el número salen de
// my_referral_link, que crea el enlace la primera vez. Solo existe en la construcción de pregrado
import { Copy, Share2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { useCloud } from '@/app/cloudState';
import type { MyReferralLink } from '@/data/attribution/attribution';
import { inviteLinkHere, loadMyReferralLinkClaiming } from '@/data/attribution/pendingInvite';
import { getCloud } from '@/data/cloud/client';
import { browserLinkShareDeps, type LinkShareDeps } from '@/features/party/referralLink';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { ErrorState, LoadingState } from '@/ui/states/states';
import { MyCommissionsCard, type LoadMyCommissions } from './MyCommissionsCard';
import { MyCreditsCard, type LoadMyCredits } from './MyCreditsCard';

const text = referralsLaneText.invite;

type Loaded =
  { status: 'loading' } | { status: 'failed' } | { status: 'ready'; link: MyReferralLink };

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

export function InviteScreen({
  load = defaultLoad,
  shareDeps,
  loadCommissions,
  loadCredits,
}: InviteScreenProps) {
  const linked = useCloud((store) => store.state.status === 'linked');
  const [state, setState] = useState<Loaded>({ status: 'loading' });
  const [tick, setTick] = useState(0);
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

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setTick((value) => value + 1);
  }, []);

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
  if (!linked) {
    body = <p className="text-sm text-fg-muted">{text.needsAccount}</p>;
  } else if (state.status === 'loading') {
    body = <LoadingState label={text.loading} />;
  } else if (state.status === 'failed') {
    body = <ErrorState title={text.errorTitle} description={text.errorBody} onRetry={retry} />;
  } else {
    const url = inviteLinkHere(state.link.token);
    const count = state.link.registered;
    body = (
      <>
        <Card aria-labelledby="invitar-enlace">
          <CardHeader>
            <CardTitle as="h2" id="invitar-enlace">
              {text.linkLabel}
            </CardTitle>
          </CardHeader>
          <p
            className="m-0 min-w-0 truncate font-mono text-sm"
            title={url}
            data-testid="invite-link"
          >
            {url}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button
              onClick={() => {
                void copy(url);
              }}
            >
              <Copy aria-hidden />
              {text.copy}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                void share(url);
              }}
            >
              <Share2 aria-hidden />
              {text.share}
            </Button>
            <span role="status" className="text-sm text-fg-muted">
              {message}
            </span>
          </div>
        </Card>
        {/* Para quien es promotor, sus comisiones van antes que las personas registradas */}
        <MyCommissionsCard {...(loadCommissions ? { load: loadCommissions } : {})} />
        <MyCreditsCard {...(loadCredits ? { load: loadCredits } : {})} />
        <Card aria-labelledby="invitar-registrados">
          <CardHeader>
            <CardTitle as="h2" id="invitar-registrados">
              {text.registeredTitle}
            </CardTitle>
            <CardDescription>{text.privacy}</CardDescription>
          </CardHeader>
          <p className="text-sm" data-testid="invite-count">
            {count === 0 ? text.registeredNone : text.registered(count)}
          </p>
        </Card>
      </>
    );
  }

  return (
    <>
      <ScreenHeader title={text.title} description={text.description} />
      <div className="flex max-w-reading flex-col gap-4">{body}</div>
    </>
  );
}
