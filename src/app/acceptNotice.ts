// Aceptar la versión vigente del aviso de privacidad. Lo usan la franja que avisa del cambio (NoticeUpdateNotice) y las
// fechas importantes del Calendario, que lo piden antes de guardar una fecha visible para el instructor
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import { loadCloud } from '@/data/cloud/client';
import type { DataApi } from '@/data/context';
import type { User } from '@/data/schemas/people';
import { acceptCurrentNotice } from '@/data/usecases/profile';
import type { CloudState } from './cloudState';

/** Deja constancia en este equipo y, con la cuenta de la nube conectada, también allá. No cambia ningún permiso */
export async function acceptNoticeEverywhere(
  api: Pick<DataApi, 'repos' | 'recordEvent'>,
  user: User,
  cloudState: CloudState,
): Promise<void> {
  await acceptCurrentNotice(api, user);
  if (cloudState.status !== 'linked') return;
  const cloud = await loadCloud();
  if (!cloud) return;
  // Se baja al aceptar, porque la cuenta de la nube no hace falta para abrir la app (14.4)
  const { recordPrivacyAcceptance } = await import('@/data/cloud/account');
  await recordPrivacyAcceptance(cloud, cloudState.identity.authId, PRIVACY_NOTICE_VERSION);
}
