// Si la copia de banderas del navegador ya es la que tiene el Supabase simulado. Así la ayuda que aplica las banderas del
// servidor espera la copia nueva y no cualquier copia, como una vieja de una visita anterior. Compara como la app al
// copiar las banderas (mirrorRemoteFlags), sin importar el orden de las claves ni las banderas que este build no conoce.
// Sin la clave en el servidor la copia que vale es ninguna
import { StoredFlagsSchema, type StoredFlags } from '@/config/featureFlags';
import { sameFlags } from '@/data/cloud/featureFlags';

/** La copia del navegador como la lee la app. Una que no se entiende cuenta como ninguna */
function parseStoredCopy(raw: string | null): StoredFlags | null {
  if (!raw) return null;
  try {
    const parsed = StoredFlagsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * stored es lo que guarda localStorage en FLAGS_KEY y server el valor de feature_flags en el servidor (undefined sin la
 * clave). Un valor del servidor que no cumple el formato nunca llega a la copia, así que nunca coincide
 */
export function storedCopyMatchesServer(stored: string | null, server: unknown): boolean {
  if (server === undefined) return sameFlags(parseStoredCopy(stored), null);
  const expected = StoredFlagsSchema.safeParse(server);
  return expected.success && sameFlags(parseStoredCopy(stored), expected.data);
}
