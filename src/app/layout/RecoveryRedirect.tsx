// Lleva a recuperar la contraseña a quien abrió el enlace del correo. Ese enlace abre una sesión que solo sirve
// para elegir la contraseña nueva, y el código del mismo correo queda gastado, así que sin esto el alumno caía en
// la app como si hubiera entrado y nunca veía «Elige tu contraseña nueva». También lleva a pedir otro cuando el
// enlace regresó vencido. La marca sale de la dirección, no del evento PASSWORD_RECOVERY, porque ese evento también
// lo emiten la página de crear contraseña de los migrados y otras pestañas (src/data/cloud/recovery.ts). No pinta nada.
import { useEffect, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { hasRecoveryArrival, subscribeRecoveryLink } from '@/data/cloud/recovery';
import { accessLaneText } from '@/i18n/lanes/access';
import { migrationLaneText } from '@/i18n/lanes/migration';

export function RecoveryRedirect() {
  const arrived = useSyncExternalStore(subscribeRecoveryLink, hasRecoveryArrival, () => false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const target = accessLaneText.paths.forgot;
  useEffect(() => {
    // Se lee en vivo. Con el valor del render anterior, guardar la contraseña regresaba a esta pantalla
    if (!arrived || !hasRecoveryArrival()) return;
    // La página de crear contraseña de los migrados ya hace su propia recuperación
    if (pathname === target || pathname === migrationLaneText.paths.createPassword) return;
    void navigate(target, { replace: true });
  }, [arrived, pathname, navigate, target]);
  return null;
}
