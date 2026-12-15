// Las ventas del tablero hablan con la base por este objeto. La pantalla lo recibe por parámetro (con este como valor
// por omisión), así su prueba le inyecta datos sin tocar la nube. Sin la nube configurada cada llamada regresa network
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadCloud } from '@/data/cloud/client';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import * as calls from './salesInsightsApi';
import type { SalesInsightsApi } from './types';

const offline = { ok: false, reason: 'network' } as const satisfies CourseAdminResult<never>;

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createSalesInsightsApi(
  getCloud: () => Promise<SupabaseClient | null>,
): SalesInsightsApi {
  return {
    series: async (range) => {
      const cloud = await getCloud();
      return cloud ? calls.series(cloud, range) : offline;
    },
    byInstructor: async (range) => {
      const cloud = await getCloud();
      return cloud ? calls.byInstructor(cloud, range) : offline;
    },
    royalty: async () => {
      const cloud = await getCloud();
      return cloud ? calls.royalty(cloud) : offline;
    },
    saveRoyalty: async (shares) => {
      const cloud = await getCloud();
      return cloud ? calls.saveRoyalty(cloud, shares) : offline;
    },
    royaltySplit: async (range) => {
      const cloud = await getCloud();
      return cloud ? calls.royaltySplit(cloud, range) : offline;
    },
    order: async (orderId) => {
      const cloud = await getCloud();
      return cloud ? calls.order(cloud, orderId) : offline;
    },
  };
}

export const salesInsightsApi: SalesInsightsApi = createSalesInsightsApi(loadCloud);
