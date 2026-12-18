// Los próximos cursos del panel hablan con la base por este objeto. La pantalla lo recibe por parámetro (con este como
// valor por omisión), así su prueba le inyecta datos sin tocar la nube. Sin la nube configurada cada llamada regresa network
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadCloud } from '@/data/cloud/client';
import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import type { UpcomingAdminApi } from './types';
import * as calls from './upcomingAdminApi';

const offline = { ok: false, reason: 'network' } as const satisfies CourseAdminResult<never>;

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createUpcomingAdminApi(
  getCloud: () => Promise<SupabaseClient | null>,
): UpcomingAdminApi {
  return {
    list: async () => {
      const cloud = await getCloud();
      return cloud ? calls.list(cloud) : offline;
    },
    create: async (input) => {
      const cloud = await getCloud();
      return cloud ? calls.create(cloud, input) : offline;
    },
    update: async (id, input) => {
      const cloud = await getCloud();
      return cloud ? calls.update(cloud, id, input) : offline;
    },
    setActive: async (id, active) => {
      const cloud = await getCloud();
      return cloud ? calls.setActive(cloud, id, active) : offline;
    },
    remove: async (id) => {
      const cloud = await getCloud();
      return cloud ? calls.remove(cloud, id) : offline;
    },
    openPreview: async (id) => {
      const cloud = await getCloud();
      return cloud ? calls.openPreview(cloud, id) : offline;
    },
    notifyOpen: async (id, subjectSlug) => {
      const cloud = await getCloud();
      return cloud ? calls.notifyOpen(cloud, id, subjectSlug) : offline;
    },
  };
}

export const upcomingAdminApi: UpcomingAdminApi = createUpcomingAdminApi(loadCloud);
