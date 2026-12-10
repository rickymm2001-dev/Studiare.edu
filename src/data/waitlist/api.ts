// El panel del registro anticipado habla con la base por este objeto. La pantalla lo recibe por parámetro (con este
// como valor por omisión), así sus pruebas le inyectan datos sin tocar la nube. Sin la nube configurada cada llamada
// regresa network
import { loadCloud } from '@/data/cloud/client';
import {
  listAllWaitlist,
  listWaitlist,
  loadWaitlistCounts,
  removeWaitlistEntry,
  type WaitlistAdminCloud,
  type WaitlistAdminResult,
} from './waitlistAdmin';

export interface WaitlistAdminApi {
  list: (slug: string | null, page: number, pageSize?: number) => ReturnType<typeof listWaitlist>;
  counts: (slug: string | null) => ReturnType<typeof loadWaitlistCounts>;
  remove: (id: string) => ReturnType<typeof removeWaitlistEntry>;
  listAll: (slug: string | null) => ReturnType<typeof listAllWaitlist>;
}

const offline = { ok: false, reason: 'network' } as const satisfies WaitlistAdminResult<never>;

async function withCloud<T>(
  run: (cloud: WaitlistAdminCloud) => Promise<T>,
): Promise<T | typeof offline> {
  const cloud = await loadCloud();
  return cloud ? run(cloud) : offline;
}

export const waitlistAdminApi: WaitlistAdminApi = {
  list: (slug, page, pageSize) => withCloud((cloud) => listWaitlist(cloud, slug, page, pageSize)),
  counts: (slug) => withCloud((cloud) => loadWaitlistCounts(cloud, slug)),
  remove: (id) => withCloud((cloud) => removeWaitlistEntry(cloud, id)),
  listAll: (slug) => withCloud((cloud) => listAllWaitlist(cloud, slug)),
};
