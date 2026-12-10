// Lleva a elegir la contraseña nueva a quien abrió el enlace de recuperación del correo. Ese enlace abre una
// sesión que solo sirve para eso, y el código del mismo correo queda gastado, así que sin esto el alumno caía en
// la app como si hubiera entrado y nunca veía «Elige tu contraseña nueva». La marca la pone el cliente de la nube
// antes de que React monte, o el evento PASSWORD_RECOVERY de Supabase (src/data/cloud/recovery.ts). No pinta nada.
import { useEffect, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { hasRecoveryLink, subscribeRecoveryLink } from '@/data/cloud/recovery';
import { accessLaneText } from '@/i18n/lanes/access';

export function RecoveryRedirect() {
  const arrived = useSyncExternalStore(subscribeRecoveryLink, hasRecoveryLink, () => false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const target = accessLaneText.paths.forgot;
  useEffect(() => {
    if (arrived && pathname !== target) void navigate(target, { replace: true });
  }, [arrived, pathname, navigate, target]);
  return null;
}
