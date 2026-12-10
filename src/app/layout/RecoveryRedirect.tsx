// Lleva a recuperar la contraseña a quien abrió el enlace del correo. Ese enlace abre una sesión que solo sirve
// para elegir la contraseña nueva, y el código del mismo correo queda gastado, así que sin esto el alumno caía en
// la app como si hubiera entrado y nunca veía «Elige tu contraseña nueva».
// NO navega por la sola presencia del token en la dirección. Navegar borraría #access_token antes de que el SDK lo
// lea, y además cualquiera puede escribir esa dirección. Navega cuando el SDK validó ese mismo token (marca
// «verificado», src/data/cloud/recovery.ts). Si la nube ya inicializó y el token pendiente nunca se verificó, lo
// descarta y lleva a recuperar con el aviso de enlace vencido. Mientras tanto no toca la URL. No pinta nada.
import { useEffect, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useAccess } from '@/app/accessState';
import { loadCloud } from '@/data/cloud/client';
import {
  hasPendingRecoveryLink,
  hasRecoveryArrival,
  lapsePendingRecovery,
  subscribeRecoveryLink,
} from '@/data/cloud/recovery';
import { accessLaneText } from '@/i18n/lanes/access';
import { migrationLaneText } from '@/i18n/lanes/migration';

/** Lo que se espera, tras inicializar la nube, a que llegue PASSWORD_RECOVERY (el SDK lo emite en un setTimeout 0) */
const VERIFY_GRACE_MS = 600;
/** Si la nube no inicializa en este tiempo, el enlace se da por vencido */
const INIT_CAP_MS = 15_000;

export function RecoveryRedirect() {
  const arrived = useSyncExternalStore(subscribeRecoveryLink, hasRecoveryArrival, () => false);
  const pending = useSyncExternalStore(subscribeRecoveryLink, hasPendingRecoveryLink, () => false);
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

  // Con un token pendiente, se espera a que la nube inicialice. Si no llegó la verificación, el enlace no sirvió
  useEffect(() => {
    if (!pending) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const lapse = () => {
      if (stopped || !hasPendingRecoveryLink()) return;
      lapsePendingRecovery();
      useAccess.getState().recheck?.();
    };
    const cap = setTimeout(lapse, INIT_CAP_MS);
    void loadCloud()
      .then(async (cloud) => {
        if (cloud) await cloud.auth.getSession();
        if (stopped) return;
        timer = setTimeout(lapse, VERIFY_GRACE_MS);
      })
      .catch(() => {
        if (!stopped) timer = setTimeout(lapse, VERIFY_GRACE_MS);
      });
    return () => {
      stopped = true;
      clearTimeout(cap);
      if (timer) clearTimeout(timer);
    };
  }, [pending]);

  return null;
}
