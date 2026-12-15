// Las dos acciones sobre una cuenta que cierran sesiones. Cada una regresa la frase que se le dice a quien la pidió
import { releaseUserDevice, type CloudUser } from '@/data/cloud/adminUsers';
import { loadCloud } from '@/data/cloud/client';
import { resetUserMfa } from '@/data/cloud/mfa';
import { t } from '@/i18n/es-MX';

/** Libera el dispositivo de una cuenta, por ejemplo de quien llegó al límite de cambios (H17) */
export async function releaseDeviceOf(user: CloudUser): Promise<string> {
  const cloud = await loadCloud();
  const text = t.accounts.admin.device;
  if (!cloud) return text.failed;
  const result = await releaseUserDevice(cloud, user.id);
  if (!result.ok) return text.failed;
  return result.hadDevice ? text.released(user.alias) : text.noDevice(user.alias);
}

/** Solo el dueño, y el servidor lo vuelve a revisar con su propio segundo factor (B9) */
export async function resetMfaNote(
  user: Pick<CloudUser, 'id' | 'alias'>,
): Promise<{ kind: 'ok' | 'error'; text: string }> {
  const cloud = await loadCloud();
  const text = t.accounts.admin.mfaReset;
  if (!cloud) return { kind: 'error', text: text.errors.failed };
  const result = await resetUserMfa(cloud, user.id);
  return result.ok
    ? { kind: 'ok', text: text.done(user.alias) }
    : { kind: 'error', text: text.errors[result.reason] };
}

export const resetMfaOf = async (user: CloudUser): Promise<string> =>
  (await resetMfaNote(user)).text;
