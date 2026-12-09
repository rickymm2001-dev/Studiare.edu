// Token del enlace de invitación (E1, docs/ATRIBUCION.md). Quien abre /i/<token> sin cuenta guarda el token en este
// navegador. Cuando su alta termina, la app lo manda una sola vez a claim_attribution. Con o sin token la llamada se
// hace una sola vez por cuenta, porque una alta sin enlace también deja su fila de llegó solo, y eso es lo que cierra
// la puerta. La base decide todo (ventana de 24 horas, primer enlace gana, herencia del promotor). Aquí solo se lleva
// el token, que es aleatorio y no es dato personal, y se evita repetir la llamada.
import type { SupabaseClient } from '@supabase/supabase-js';
import { claimAttribution, INVITE_TOKEN, type ClaimResult } from './attribution';

export const PENDING_INVITE_KEY = 'studiare.invite-pending.v1';
const SETTLED_PREFIX = 'studiare.attribution-settled.v1:';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function browserStorage(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // El navegador puede negar el acceso, por ejemplo en una ventana privada
    return null;
  }
}

/** El token de la dirección, limpio. null si no tiene la forma de un token */
export function inviteTokenFromParam(raw: string | undefined): string | null {
  const token = (raw ?? '').trim().toLowerCase();
  return INVITE_TOKEN.test(token) ? token : null;
}

export function storePendingInvite(token: string, storage: Store | null = browserStorage()): void {
  try {
    if (INVITE_TOKEN.test(token)) storage?.setItem(PENDING_INVITE_KEY, token);
  } catch {
    // Almacenamiento lleno o bloqueado. Sin token la cuenta queda como llegó sola
  }
}

export function readPendingInvite(storage: Store | null = browserStorage()): string | null {
  try {
    const token = storage?.getItem(PENDING_INVITE_KEY) ?? null;
    return token !== null && INVITE_TOKEN.test(token) ? token : null;
  } catch {
    return null;
  }
}

export function clearPendingInvite(storage: Store | null = browserStorage()): void {
  try {
    storage?.removeItem(PENDING_INVITE_KEY);
  } catch {
    // Nada que borrar
  }
}

export function isAttributionSettled(
  authId: string,
  storage: Store | null = browserStorage(),
): boolean {
  try {
    return storage?.getItem(`${SETTLED_PREFIX}${authId}`) === '1';
  } catch {
    return false;
  }
}

// Una sola llamada a la vez. La nube vuelve a revisar la cuenta varias veces seguidas al entrar
const inFlight = new Map<string, Promise<ClaimResult | null>>();

/**
 * Reclama la atribución de la cuenta, una vez. Manda el token guardado, o ninguno. Con cualquier respuesta del
 * servidor borra el token y marca la cuenta como resuelta, porque repetirlo daría lo mismo (la fila ya existe). Solo
 * si no hubo respuesta lo deja para el siguiente intento. Devuelve null si ya estaba resuelta
 */
export function claimPendingAttribution(
  cloud: SupabaseClient,
  authId: string,
  storage: Store | null = browserStorage(),
): Promise<ClaimResult | null> {
  const running = inFlight.get(authId);
  if (running) return running;
  const run = (async (): Promise<ClaimResult | null> => {
    if (isAttributionSettled(authId, storage)) {
      clearPendingInvite(storage);
      return null;
    }
    const result = await claimAttribution(cloud, readPendingInvite(storage));
    if (result !== 'failed') {
      clearPendingInvite(storage);
      try {
        storage?.setItem(`${SETTLED_PREFIX}${authId}`, '1');
      } catch {
        // Sin almacenamiento se vuelve a preguntar y la base contesta already
      }
    }
    return result;
  })().finally(() => {
    inFlight.delete(authId);
  });
  inFlight.set(authId, run);
  return run;
}

/** El enlace completo, con la ruta pública de la app. Solo lleva el token */
export function inviteLink(token: string, origin: string, basePath: string): string {
  const root = basePath.replace(/\/+$/, '');
  return new URL(`${root}/i/${token}`, origin).toString();
}

/** El enlace en esta página, con su origen y la ruta con la que se publicó la app */
export function inviteLinkHere(token: string): string {
  return inviteLink(token, window.location.origin, import.meta.env.BASE_URL);
}
