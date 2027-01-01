// Si a la cuenta no se le ofrecen créditos por invitar. Es un promotor vigente, que gana comisión, el servidor tiene los
// créditos apagados, o todavía no se sabe. Lo leen el menú lateral y Cuenta, con la misma respuesta que usa la pantalla
// Invitar, para no prometer algo que al entrar no está
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { getCloud } from '@/data/cloud/client';
import { myCommissionsOnce } from '@/features/invite/myCommissionsOnce';
import { myCreditsOnce } from '@/features/invite/myCreditsOnce';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { useCloud } from '../cloudState';
import type { MoreSection, RoleNav } from '../navigation';

interface Checked {
  accountId: string;
  withoutCredits: boolean;
}

/** Lo último que se supo de una cuenta, para pintarlo desde el primer momento al volver a montar el menú */
let lastChecked: Checked | null = null;

/**
 * Cierto hasta que las dos lecturas contestan y permiten ofrecer, también si alguna falla. Solo se pregunta por el alumno,
 * que es quien no trae el grupo de ningún panel. Cada navegación vuelve a pedir lo que falló
 */
export function useInviteWithoutCredits(nav: RoleNav): boolean {
  const { pathname } = useLocation();
  const accountId = useCloud(({ state }) =>
    state.status === 'linked' ? state.identity.authId : null,
  );
  const enabled =
    nav.groups.length === 0 &&
    isFeatureEnabled('referralRewards') &&
    nav.pinned.some((item) => item.path === shellNavText.paths.invite);
  const [checked, setChecked] = useState(lastChecked);
  useEffect(() => {
    if (!enabled || accountId === null || checked?.accountId === accountId) return;
    const cloud = getCloud();
    if (!cloud) return;
    let stopped = false;
    void Promise.all([myCommissionsOnce(accountId, cloud), myCreditsOnce(accountId, cloud)]).then(
      ([commissions, credits]) => {
        if (stopped) return;
        const promoter = commissions !== null && commissions.promoter && commissions.active;
        const off = credits !== null && (!credits.enabled || credits.rules.percent <= 0);
        // Con una sola respuesta basta para no prometer. Para ofrecer hacen falta las dos
        if (!promoter && !off && (commissions === null || credits === null)) return;
        lastChecked = { accountId, withoutCredits: promoter || off };
        setChecked(lastChecked);
      },
    );
    return () => {
      stopped = true;
    };
  }, [enabled, accountId, checked, pathname]);
  return enabled && (checked?.accountId !== accountId || checked.withoutCredits);
}

/** Las secciones de Cuenta, con Invitar sin prometer créditos a quien no los gana */
export function sectionsFor(sections: MoreSection[], withoutCredits: boolean): MoreSection[] {
  if (!withoutCredits) return sections;
  return sections.map((section) => ({
    ...section,
    items: section.items.map((item) =>
      item.path === shellNavText.paths.invite ? { ...item, label: shellNavText.side.invite } : item,
    ),
  }));
}
