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

export function useStoreData(
  loadCatalog: LoadCatalog,
  loadAccess: LoadAccess,
): { state: Loaded<StoreData>; retry: () => void } {
  const load = useCallback(async (): Promise<StoreData> => {
    const [catalog, access] = await Promise.all([
      loadCatalog(),
      loadAccess().catch(() => ({ ok: false as const })),
    ]);
    if (!catalog.ok) throw new Error('catalog');
    return { catalog: catalog.catalog, access: access.ok ? access.access : [] };
  }, [loadCatalog, loadAccess]);
  return useLoaded(load);
}
