// El buscador de compras habla con la base por este objeto. La pantalla lo recibe por parámetro (con este como valor por
// omisión), así su prueba le inyecta datos sin tocar la nube. Sin la nube configurada cada llamada regresa network
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadCloud } from '@/data/cloud/client';
import * as calls from './orderSearchApi';
import type { OrderSearchApi, OrderSearchResult } from './types';

const offline = { ok: false, reason: 'network' } as const satisfies OrderSearchResult<never>;

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createOrderSearchApi(
  getCloud: () => Promise<SupabaseClient | null>,
): OrderSearchApi {
  return {
    search: async (filters, page) => {
      const cloud = await getCloud();
      return cloud ? calls.search(cloud, filters, page) : offline;
    },
    detail: async (orderId) => {
      const cloud = await getCloud();
      return cloud ? calls.detail(cloud, orderId) : offline;
    },
  };
}

export const orderSearchApi: OrderSearchApi = createOrderSearchApi(loadCloud);
