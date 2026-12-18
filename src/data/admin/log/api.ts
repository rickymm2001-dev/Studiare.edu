// La bitácora global habla con la base por este objeto. La pantalla lo recibe por parámetro (con este como valor por
// omisión), así su prueba le inyecta datos sin tocar la nube. Sin la nube configurada la llamada regresa network
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadCloud } from '@/data/cloud/client';
import * as calls from './actionLogApi';
import type { ActionLogApi, ActionLogResult } from './types';

const offline = { ok: false, reason: 'network' } as const satisfies ActionLogResult<never>;

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createActionLogApi(getCloud: () => Promise<SupabaseClient | null>): ActionLogApi {
  return {
    list: async (filters, page) => {
      const cloud = await getCloud();
      return cloud ? calls.list(cloud, filters, page) : offline;
    },
  };
}

export const actionLogApi: ActionLogApi = createActionLogApi(loadCloud);
