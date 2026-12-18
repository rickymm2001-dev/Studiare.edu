// Las funciones y las reglas del administrador hablan con la base por este objeto. La pantalla lo recibe por parámetro
// (con este como valor por omisión), así su prueba le inyecta datos sin tocar la nube. Sin la nube configurada cada
// llamada regresa network
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadCloud } from '@/data/cloud/client';
import * as calls from './settingsApi';
import type { AdminSettingsApi, SettingsResult } from './types';

const offline = { ok: false, reason: 'network' } as const satisfies SettingsResult<never>;

/** Arma el objeto con una función que da el cliente de la nube. null es que la nube no está configurada */
export function createAdminSettingsApi(
  getCloud: () => Promise<SupabaseClient | null>,
): AdminSettingsApi {
  return {
    readFlags: async () => {
      const cloud = await getCloud();
      return cloud ? calls.readFlags(cloud) : offline;
    },
    setFlag: async (flag, enabled) => {
      const cloud = await getCloud();
      return cloud ? calls.setFlag(cloud, flag, enabled) : offline;
    },
    readSettings: async (keys) => {
      const cloud = await getCloud();
      return cloud ? calls.readSettings(cloud, keys) : offline;
    },
    updateSetting: async (key, patch) => {
      const cloud = await getCloud();
      return cloud ? calls.updateSetting(cloud, key, patch) : offline;
    },
  };
}

export const adminSettingsApi: AdminSettingsApi = createAdminSettingsApi(loadCloud);
