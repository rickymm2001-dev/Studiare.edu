// Lo que hace falta para invitar a alguien con cifras de verdad, las reglas de los créditos y el saldo de la cuenta. Sale de
// my_credits, y my_commissions dice si la cuenta es promotor, que gana comisión y no créditos. Es null mientras se sabe y
// siempre que no se deba mostrar nada, que es sin cuenta en la nube, con los créditos apagados, con un promotor vigente o si
// la lectura falla. Se pide una vez por cuenta mientras la app está abierta
import { useEffect, useState } from 'react';
import { useCloud } from '@/app/cloudState';
import { isFeatureEnabled } from '@/config/featureFlags';
import { getCloud } from '@/data/cloud/client';
import { myCommissionsOnce, resetMyCommissionsOnce } from './myCommissionsOnce';
import { myCreditsOnce, resetMyCreditsOnce } from './myCreditsOnce';

export interface ReferralSummary {
  /** Qué parte de lo que paga su invitado recibe en créditos */
  percent: number;
  availableAfterDays: number;
  expiresMonths: number;
  maxSharePercent: number;
  /** Los créditos que ya puede usar */
  availableMxn: number;
}

export type LoadReferralSummary = (accountId: string) => Promise<ReferralSummary | null | 'failed'>;

const loadFromCloud: LoadReferralSummary = async (accountId) => {
  const cloud = getCloud();
  if (!cloud) return 'failed';
  const [credits, commissions] = await Promise.all([
    myCreditsOnce(accountId, cloud),
    myCommissionsOnce(accountId, cloud),
  ]);
  if (credits === null || commissions === null) return 'failed';
  if (!credits.enabled || (commissions.promoter && commissions.active)) return null;
  const { percent, availableAfterDays, expiresMonths, maxSharePercent } = credits.rules;
  // Sin porcentaje no hay nada que ofrecer
  if (percent <= 0) return null;
  return {
    percent,
    availableAfterDays,
    expiresMonths,
    maxSharePercent,
    availableMxn: credits.availableMxn,
  };
};

const cache = new Map<string, ReturnType<LoadReferralSummary>>();

/** Olvida lo leído, después de una compra con créditos o en las pruebas */
export function resetReferralSummary(): void {
  cache.clear();
  resetMyCommissionsOnce();
  resetMyCreditsOnce();
}

function cached(accountId: string, load: LoadReferralSummary) {
  const known = cache.get(accountId);
  if (known) return known;
  const asked = load(accountId).catch(() => 'failed' as const);
  cache.set(accountId, asked);
  void asked.then((result) => {
    // Lo que falló se vuelve a pedir la próxima vez
    if (result === 'failed' && cache.get(accountId) === asked) cache.delete(accountId);
  });
  return asked;
}

export function useReferralSummary(
  load: LoadReferralSummary = loadFromCloud,
): ReferralSummary | null {
  const accountId = useCloud((store) =>
    store.state.status === 'linked' ? store.state.identity.authId : null,
  );
  const enabled = isFeatureEnabled('inviteArea') && isFeatureEnabled('referralRewards');
  const [loaded, setLoaded] = useState<{ accountId: string; summary: ReferralSummary } | null>(
    null,
  );
  useEffect(() => {
    if (accountId === null || !enabled) return;
    let stopped = false;
    void cached(accountId, load).then((result) => {
      if (stopped) return;
      setLoaded(result && result !== 'failed' ? { accountId, summary: result } : null);
    });
    return () => {
      stopped = true;
    };
  }, [accountId, enabled, load]);
  // Al cambiar de cuenta no se queda a la vista el saldo de la anterior
  return enabled && loaded?.accountId === accountId ? loaded.summary : null;
}
