// Enlace del correo de migración (M3). El alumno migrado tiene cuenta sin contraseña. El correo trae un enlace de
// un solo uso hacia la app con el token_hash que pidió el script a Supabase (generateLink de tipo recovery). La
// página lo canjea aquí por una sesión de recuperación, que sirve solo para elegir la contraseña con updatePassword
// (password.ts). Nunca lanza: responde con un motivo, como el resto de la capa de acceso.
import type { SupabaseClient } from '@supabase/supabase-js';

/** La forma de un token_hash de Supabase. Cualquier otra cosa ni siquiera se manda */
export const TOKEN_HASH = /^[A-Za-z0-9_-]{8,200}$/;

export type WelcomeLinkResult =
  { ok: true } | { ok: false; reason: 'invalid' | 'rate_limited' | 'failed' };

/** Canjea el enlace del correo de migración. Un enlace vencido, ya usado o mal escrito es invalid */
export async function verifyWelcomeLink(
  cloud: SupabaseClient,
  tokenHash: string,
): Promise<WelcomeLinkResult> {
  if (!TOKEN_HASH.test(tokenHash)) return { ok: false, reason: 'invalid' };
  try {
    const { data, error } = await cloud.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
    if (!error && data.session) return { ok: true };
    const status =
      typeof error === 'object' &&
      error !== null &&
      typeof (error as { status?: unknown }).status === 'number'
        ? (error as { status: number }).status
        : undefined;
    if (status === 429) return { ok: false, reason: 'rate_limited' };
    if (status !== undefined && status >= 400 && status < 500)
      return { ok: false, reason: 'invalid' };
    // Sin error y sin sesión tampoco sirve el enlace
    return error ? { ok: false, reason: 'failed' } : { ok: false, reason: 'invalid' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
