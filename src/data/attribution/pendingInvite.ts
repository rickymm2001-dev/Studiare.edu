// Token del enlace de invitación (E1, docs/ATRIBUCION.md). Quien abre /i/<token> sin cuenta guarda el token en este
// navegador. Cuando su alta termina, la app lo manda una sola vez a claim_attribution. Con o sin token la llamada se
// hace una sola vez por cuenta, porque una alta sin enlace también deja su fila de llegó solo, y eso es lo que cierra
// la puerta. La base decide todo (ventana de 24 horas, primer enlace gana, herencia del promotor). Aquí solo se lleva
// el token, que es aleatorio y no es dato personal, y se evita repetir la llamada.
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CLAIM_FIRST,
  claimAttribution,
  fetchMyReferralLink,
  INVITE_TOKEN,
  type ClaimResult,
  type MyReferralLink,
} from './attribution';
import { z } from 'zod';

export const PENDING_INVITE_KEY = 'studiare.invite-pending.v1';
/** El token guardado vale 30 días. Pasado ese tiempo se descarta y la cuenta llega sola */
export const PENDING_INVITE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const PendingSchema = z.object({
  token: z.string().regex(INVITE_TOKEN),
  savedAt: z.number(),
});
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

/**
 * Guarda el token con su fecha. El primer enlace que se abre gana: si ya hay uno vigente, no se sobrescribe, igual
 * que en el servidor, donde el primer enlace vale para siempre. Uno viejo o dañado sí se reemplaza
 */
export function storePendingInvite(
  token: string,
  storage: Store | null = browserStorage(),
  now: number = Date.now(),
): void {
  try {
    if (!INVITE_TOKEN.test(token) || storage === null) return;
    if (readPendingInvite(storage, now) !== null) return;
    storage.setItem(PENDING_INVITE_KEY, JSON.stringify({ token, savedAt: now }));
  } catch {
    // Almacenamiento lleno o bloqueado. Sin token la cuenta queda como llegó sola
  }
}

/** El token vigente, o null. Si pasó el plazo o está dañado, lo borra */
export function readPendingInvite(
  storage: Store | null = browserStorage(),
  now: number = Date.now(),
): string | null {
  try {
    const raw = storage?.getItem(PENDING_INVITE_KEY) ?? null;
    if (raw === null) return null;
    let value: unknown = null;
    try {
      value = JSON.parse(raw);
    } catch {
      // Dañado. Se borra abajo
    }
    const parsed = PendingSchema.safeParse(value);
    if (
      parsed.success &&
      parsed.data.savedAt <= now + DAY_MS &&
      now - parsed.data.savedAt <= PENDING_INVITE_DAYS * DAY_MS
    ) {
      return parsed.data.token;
    }
    storage?.removeItem(PENDING_INVITE_KEY);
    return null;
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

/**
 * Mi enlace para la pantalla Invitar. Si el servidor dice que primero se reclame (la cuenta no tiene fila de
 * atribución), reclama con el token guardado o sin él, borra el token y pide el enlace otra vez, una sola vez más
 */
export async function loadMyReferralLinkClaiming(
  cloud: SupabaseClient,
  storage: Store | null = browserStorage(),
): Promise<MyReferralLink | null> {
  const first = await fetchMyReferralLink(cloud);
  if (first !== CLAIM_FIRST) return first;
  const result = await claimAttribution(cloud, readPendingInvite(storage));
  if (result === 'failed') return null;
  clearPendingInvite(storage);
  const second = await fetchMyReferralLink(cloud);
  return second === null || second === CLAIM_FIRST ? null : second;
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
