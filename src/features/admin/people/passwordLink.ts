// Mandar otra vez el correo para crear o cambiar la contraseña desde la ficha de una persona. Es exactamente el camino
// de Olvidé mi contraseña en la entrada y de Crear contraseña de los alumnos migrados. requestPasswordReset con el correo
// limpio y redirectUrl(), así el correo, el enlace y el código son los mismos que ya conoce el alumno. No toca el
// servidor ni la base. Aquí también vive la espera entre dos envíos a la misma cuenta, sin React
import { loadCloud } from '@/data/cloud/client';
import { requestPasswordReset } from '@/data/cloud/password';
import type { AppRole } from '@/engines/roles';
import { cleanEmail, redirectUrl } from '@/features/access/accessHelpers';

export type PasswordLinkResult =
  { ok: true } | { ok: false; reason: 'rate_limited' | 'failed' | 'no_cloud' };

/** Manda el correo al correo dado. Nunca lanza */
export type PasswordLinkSender = (email: string) => Promise<PasswordLinkResult>;

export const sendPasswordLink: PasswordLinkSender = async (email) => {
  try {
    const cloud = await loadCloud();
    if (!cloud) return { ok: false, reason: 'no_cloud' };
    return await requestPasswordReset(cloud, {
      email: cleanEmail(email),
      redirectTo: redirectUrl(),
    });
  } catch {
    return { ok: false, reason: 'failed' };
  }
};

/** Solo un administrador manda el enlace a otra persona */
export const canSendPasswordLink = (role: AppRole): boolean => role === 'admin' || role === 'owner';

/**
 * Lo que se espera entre dos envíos a la misma cuenta. Es el mínimo que Supabase Auth deja entre dos correos a una misma
 * persona, así un segundo clic no gasta un intento que el servidor va a rechazar
 */
export const PASSWORD_LINK_COOLDOWN_MS = 60_000;

// Cuándo se mandó el último a cada cuenta, por su id. Vive mientras la pestaña esté abierta, así que cerrar y volver
// a abrir la ficha no salta la espera
const sentAt = new Map<string, number>();

/** Milisegundos que faltan para poder mandarlo otra vez a esa cuenta. 0 si ya se puede. La hora se pasa en pruebas */
export function cooldownLeft(userId: string, now: number = Date.now()): number {
  const at = sentAt.get(userId);
  if (at === undefined) return 0;
  // Un reloj que se atrasa no alarga la espera más de un minuto
  return Math.min(PASSWORD_LINK_COOLDOWN_MS, Math.max(0, at + PASSWORD_LINK_COOLDOWN_MS - now));
}

/** Anota que se acaba de mandar a esa cuenta. La hora se pasa en pruebas */
export function markPasswordLinkSent(userId: string, now: number = Date.now()): void {
  sentAt.set(userId, now);
}

/** Olvida todos los envíos. Solo para las pruebas */
export function clearPasswordLinkCooldowns(): void {
  sentAt.clear();
}

/** Los segundos que se muestran, redondeados hacia arriba para no decir 0 mientras todavía falta */
export const secondsLeft = (millis: number): number => Math.ceil(millis / 1000);
