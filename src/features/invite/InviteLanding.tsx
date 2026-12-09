// Quien abre el enlace de un compañero, /i/<token>. Sin cuenta, guarda el token en este navegador y sigue a la
// bienvenida, donde crea su cuenta. Al terminar el alta, la app lo manda una sola vez al servidor (src/app/cloud.tsx).
// Con la sesión iniciada no hace nada y lleva a Inicio: el servidor tampoco atribuye fuera del alta. Funciona sin sesión
import { useEffect } from 'react';
import { Navigate, useParams } from 'react-router';
import { screenPath } from '@/app/screens';
import { useCloud } from '@/app/cloudState';
import { cloudConfigured } from '@/data/cloud/client';
import { inviteTokenFromParam, storePendingInvite } from '@/data/attribution/pendingInvite';
import { referralsLaneText } from '@/i18n/lanes/referrals';

export function InviteLanding() {
  const { token } = useParams();
  const linked = useCloud((store) => store.state.status === 'linked');
  const valid = inviteTokenFromParam(token);
  const store = !linked && valid !== null && cloudConfigured();

  useEffect(() => {
    if (store && valid) storePendingInvite(valid);
  }, [store, valid]);

  return (
    <>
      <p role="status" className="sr-only">
        {referralsLaneText.landing.opening}
      </p>
      <Navigate to={linked ? screenPath('home') : screenPath('onboarding')} replace />
    </>
  );
}
