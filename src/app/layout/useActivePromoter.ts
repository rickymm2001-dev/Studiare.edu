// Si la cuenta es un promotor vigente, que por invitar gana comisión y no créditos. Lo leen el menú lateral y Cuenta, para
// no ofrecerle créditos
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { getCloud } from '@/data/cloud/client';
import { myCommissionsOnce } from '@/features/invite/myCommissionsOnce';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { useCloud } from '../cloudState';
import type { MoreSection, RoleNav } from '../navigation';

/** Lo último que se supo de una cuenta, para pintarlo desde el primer momento al volver a montar el menú */
let checkedPromoter: { accountId: string; active: boolean } | null = null;

/**
 * Falso mientras se sabe y si la lectura falla. Solo se pregunta por el alumno, que es quien no trae el grupo de ningún
 * panel. Cada navegación vuelve a pedir lo que falló
 */
export function useActivePromoter(nav: RoleNav): boolean {
  const { pathname } = useLocation();
  const accountId = useCloud(({ state }) =>
    state.status === 'linked' ? state.identity.authId : null,
  );
  const enabled =
    nav.groups.length === 0 &&
    isFeatureEnabled('referralRewards') &&
    nav.pinned.some((item) => item.path === shellNavText.paths.invite);
  const [checked, setChecked] = useState(checkedPromoter);
  useEffect(() => {
    if (!enabled || accountId === null || checked?.accountId === accountId) return;
    const cloud = getCloud();
    if (!cloud) return;
    let stopped = false;
    void myCommissionsOnce(accountId, cloud).then((reply) => {
      if (stopped || reply === null) return;
      checkedPromoter = { accountId, active: reply.promoter && reply.active };
      setChecked(checkedPromoter);
    });
    return () => {
      stopped = true;
    };
  }, [enabled, accountId, checked, pathname]);
  return enabled && checked?.accountId === accountId && checked.active;
}

/** Las secciones de Cuenta, con Invitar sin prometer créditos a un promotor vigente */
export function sectionsFor(sections: MoreSection[], promoter: boolean): MoreSection[] {
  if (!promoter) return sections;
  return sections.map((section) => ({
    ...section,
    items: section.items.map((item) =>
      item.path === shellNavText.paths.invite ? { ...item, label: shellNavText.side.invite } : item,
    ),
  }));
}
