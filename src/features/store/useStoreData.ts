// La vitrina junto con lo que el alumno ya tiene. El acceso es opcional: sin sesión, en otro dispositivo o si
// falla, la vitrina se ve igual con todo por comprar (el servidor rechaza una compra repetida). Si falla la
// vitrina sí es error
import { useCallback } from 'react';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import type { LoadAccess, LoadCatalog } from './loaders';
import { useLoaded, type Loaded } from './useLoaded';

export interface StoreData {
  catalog: StoreCatalog;
  access: AccessEntry[];
}

/** Con la red colgada la tienda no se queda cargando para siempre. Pasado este tiempo ofrece intentar de nuevo */
export const STORE_LOAD_LIMIT_MS = 20_000;
/** Lo que el alumno ya tiene es opcional, así que se espera menos. Después la vitrina se ve sin esas marcas */
export const STORE_ACCESS_LIMIT_MS = 10_000;

/** Lo que tarde la carga, con un tope. Lo que llegue después ya no cuenta */
async function withLimit<T>(work: Promise<T>, limitMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('slow'));
    }, limitMs);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

export function useStoreData(
  loadCatalog: LoadCatalog,
  loadAccess: LoadAccess,
): { state: Loaded<StoreData>; retry: () => void } {
  const load = useCallback(async (): Promise<StoreData> => {
    const [catalog, access] = await Promise.all([
      withLimit(loadCatalog(), STORE_LOAD_LIMIT_MS),
      withLimit(loadAccess(), STORE_ACCESS_LIMIT_MS).catch(() => ({ ok: false as const })),
    ]);
    if (!catalog.ok) throw new Error('catalog');
    return { catalog: catalog.catalog, access: access.ok ? access.access : [] };
  }, [loadCatalog, loadAccess]);
  return useLoaded(load);
}
