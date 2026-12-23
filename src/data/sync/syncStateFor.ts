// El avance de la sincronización de este perfil con su cuenta de la nube. De él sale la clave del dueño
// (errorOwnerKey), y de esa clave los ID del apunte y los mazos de cada clase. Por eso se deja escrito al unir la
// cuenta y no hasta la primera sincronización. Si no, lo que el alumno escribe en ese rato nace con otro ID y al
// volver la clase abre un apunte vacío
import type { DataApi } from '../context';
import { emptySyncState, type SyncState } from '../schemas/sync';

/** El avance guardado, o uno nuevo desde cero si no había o si era de otra cuenta */
export async function ensureSyncState(
  api: Pick<DataApi, 'repos'>,
  userId: string,
  authId: string,
): Promise<SyncState> {
  const saved = await api.repos.syncState.get(userId);
  if (saved?.authId === authId) return saved;
  const fresh = emptySyncState(userId, authId);
  await api.repos.syncState.put(fresh);
  return fresh;
}
