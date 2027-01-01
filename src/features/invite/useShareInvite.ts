// Copiar el enlace de invitación desde cualquier pantalla. El enlace se pide al tocar y no al pintar, porque
// my_referral_link lo crea la primera vez. Si el navegador no deja copiar, el enlace queda a la vista para copiarlo a mano
import { useCallback, useState } from 'react';
import { inviteLinkHere, loadMyReferralLinkClaiming } from '@/data/attribution/pendingInvite';
import { getCloud } from '@/data/cloud/client';
import { browserLinkShareDeps, type LinkShareDeps } from '@/features/party/referralLink';

export type ShareInviteState =
  | { status: 'idle' | 'busy' | 'copied' | 'failed' }
  /** Hay enlace, pero hay que copiarlo a mano */
  | { status: 'manual'; url: string };

/** Devuelve el enlace completo, o null si no se pudo */
export type LoadInviteUrl = () => Promise<string | null>;

const loadFromCloud: LoadInviteUrl = async () => {
  const cloud = getCloud();
  const link = cloud ? await loadMyReferralLinkClaiming(cloud) : null;
  return link ? inviteLinkHere(link.token) : null;
};

export interface ShareInviteDeps {
  load?: LoadInviteUrl;
  browser?: Pick<LinkShareDeps, 'copy'>;
}

export function useShareInvite({ load = loadFromCloud, browser }: ShareInviteDeps = {}): {
  state: ShareInviteState;
  copy: () => Promise<void>;
} {
  const [state, setState] = useState<ShareInviteState>({ status: 'idle' });
  const copy = useCallback(async () => {
    setState({ status: 'busy' });
    const url = await load().catch(() => null);
    if (url === null) {
      setState({ status: 'failed' });
      return;
    }
    try {
      await (browser ?? browserLinkShareDeps()).copy(url);
      setState({ status: 'copied' });
    } catch {
      setState({ status: 'manual', url });
    }
  }, [load, browser]);
  return { state, copy };
}
