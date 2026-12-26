// Borrar la copia en la nube (D-101, Fase E bloque E6). Las dos funciones del servidor hacen el
// trabajo y aquí solo se llaman y se traduce su error. Borrar mis datos deja la cuenta y el plan.
// Borrar la cuenta quita además el correo, los pagos de la plataforma y los referidos, y antes la
// foto de perfil de Storage (B2). Antes de tocar la foto pregunta a la base qué frenaría eliminarla
// (20270209000001), así una cuenta con compras no pierde su foto en el intento. Ninguna se puede
// deshacer, así que quien llama pide confirmación.
import type { SupabaseClient } from '@supabase/supabase-js';
import { isPregradoBuild } from '@/config/audience';
import { isMissingFunction } from '@/data/catalog/rpcError';
import { readCloudAvatar } from './account';
import {
  AvatarStorageError,
  avatarPath,
  downloadAvatar,
  removeAvatar,
  uploadAvatar,
} from './avatars';

export type EraseFailure =
  | 'not_active_device'
  | 'owner'
  | 'active_subscription'
  | 'physician_reviews'
  | 'has_purchases'
  | 'open_order'
  | 'server_update'
  | 'no_session'
  | 'network'
  | 'unknown';

export type EraseResult = { ok: true } | { ok: false; reason: EraseFailure };

/** Una falla de borrado, para que la pantalla diga por qué sin repetir el código de la base */
export class CloudEraseError extends Error {
  readonly reason: EraseFailure;
  constructor(reason: EraseFailure) {
    super(reason);
    this.name = 'CloudEraseError';
    this.reason = reason;
  }
}

interface RpcError {
  code?: string | undefined;
  message?: string | undefined;
}

export function failureOf(error: RpcError): EraseFailure {
  if (error.code === '42501') {
    return /dueño/i.test(error.message ?? '') ? 'owner' : 'not_active_device';
  }
  // La base se niega a eliminar la cuenta mientras haya una suscripción con tarjeta activa (D-106)
  if (error.code === 'FR002') return 'active_subscription';
  // Una cuenta con compras pagadas, devueltas o en contracargo se conserva, y una con un pago en curso espera a que venza
  // (20270209000001_account_erase_guards.sql). Solo los contesta delete_my_account
  if (error.code === 'FR004') return 'has_purchases';
  if (error.code === 'FR003') return 'open_order';
  // Un médico con decisiones de revisión no se elimina solo. Respaldan pagos que se conservan para los
  // impuestos y la llave de review_decisions no tiene on delete (B11, 8.33 del plan de B11)
  if (error.code === '23503') return 'physician_reviews';
  if (error.code === '28000') return 'no_session';
  // Sin código es que la petición ni llegó al servidor
  if (!error.code) return 'network';
  return 'unknown';
}

async function call(
  cloud: Pick<SupabaseClient, 'rpc'>,
  name: 'delete_my_data' | 'delete_my_account',
): Promise<EraseResult> {
  try {
    const { error } = await cloud.rpc(name);
    return error ? { ok: false, reason: failureOf(error) } : { ok: true };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Borra el estudio del alumno en la nube. La cuenta, el plan y los pagos se quedan */
export const eraseCloudData = (cloud: Pick<SupabaseClient, 'rpc'>) => call(cloud, 'delete_my_data');

/** La foto que tiene la cuenta, para devolverla si no se pudo eliminar. null si la fila no dice que hay */
async function currentPhoto(
  cloud: Pick<SupabaseClient, 'from' | 'storage'>,
  authId: string,
): Promise<string | null> {
  const remote = await readCloudAvatar(cloud, authId);
  if (remote.status !== 'ok' || remote.avatar?.kind !== 'photo') return null;
  return downloadAvatar(cloud, avatarPath(authId));
}

/** Lo que contesta my_account_delete_blocker, el mismo freno que pondría delete_my_account */
const BLOCKERS: Readonly<Record<string, EraseFailure>> = {
  owner: 'owner',
  has_purchases: 'has_purchases',
  active_subscription: 'active_subscription',
  has_open_order: 'open_order',
};

/**
 * Qué frenaría eliminar la cuenta, según la base, antes de tocar nada (20270209000001). null si nada
 * frena. Si la base todavía no tiene la función, en pregrado frena con server_update, porque el
 * delete_my_account de antes se lleva las compras en cascada y la pantalla ya dice que una cuenta con
 * compras se conserva. En el ENARM, en pausa, decide delete_my_account como antes. Sin sesión, desde
 * otro dispositivo o sin red se detiene aquí, porque delete_my_account contestaría lo mismo. Otra
 * falla de la pregunta, como un tropiezo del servidor, en pregrado también frena (unknown) por la misma
 * razón que server_update, y el alumno lo intenta otra vez. En el ENARM deja decidir a delete_my_account.
 * Un freno que la app no conoce es unknown, así no se toca la foto de una cuenta que la base no va a
 * eliminar
 */
async function blockerBeforeErase(
  cloud: Pick<SupabaseClient, 'rpc'>,
): Promise<EraseFailure | null> {
  try {
    const reply = await cloud.rpc('my_account_delete_blocker');
    if (reply.error) {
      if (isMissingFunction(reply.error)) return isPregradoBuild() ? 'server_update' : null;
      const reason = failureOf(reply.error);
      if (reason === 'no_session' || reason === 'not_active_device' || reason === 'network') {
        return reason;
      }
      return isPregradoBuild() ? 'unknown' : null;
    }
    const blocker: unknown = reply.data;
    if (blocker === null || blocker === undefined) return null;
    return typeof blocker === 'string' ? (BLOCKERS[blocker] ?? 'unknown') : 'unknown';
  } catch {
    return 'network';
  }
}

/**
 * Borra la cuenta completa. Después de esto el correo queda libre. Primero pregunta a la base si algo
 * la frena, como sus compras, y si sí, contesta eso sin tocar la foto ni la cuenta. Luego quita la
 * foto de perfil con la API de Storage y la sesión del alumno, porque Storage no deja que la base
 * borre sus archivos y la foto quedaría huérfana. Se quita de su ruta fija aunque la fila no diga que
 * hay una. Si no se pudo quitar no se borra nada. Si después la base no deja eliminar la cuenta, por
 * algo que la pregunta no ve, la foto vuelve a su lugar
 */
export async function deleteCloudAccount(
  cloud: Pick<SupabaseClient, 'rpc' | 'storage' | 'from'>,
  authId: string,
): Promise<EraseResult> {
  const blocked = await blockerBeforeErase(cloud);
  if (blocked) return { ok: false, reason: blocked };
  const backup = await currentPhoto(cloud, authId);
  try {
    await removeAvatar(cloud, authId);
  } catch (error) {
    const answered = error instanceof AvatarStorageError && !error.network;
    return { ok: false, reason: answered ? 'unknown' : 'network' };
  }
  const result = await call(cloud, 'delete_my_account');
  if (!result.ok && backup) {
    try {
      await uploadAvatar(cloud, authId, backup);
    } catch (error) {
      // Queda solo en consola. Sus dispositivos conservan la foto y vuelve al elegir otra
      console.warn(
        `La foto de perfil no se pudo devolver a Storage. ${error instanceof Error ? error.message : ''}`,
      );
    }
  }
  return result;
}
