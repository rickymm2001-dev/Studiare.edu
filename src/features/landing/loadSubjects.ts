import type { StoreSubject } from '@/data/catalog/storeCatalog';

/** Lee las materias publicadas. Cualquier fallo, o ninguna materia, es una lista vacía */
export async function loadLandingSubjects(): Promise<StoreSubject[]> {
  try {
    const { loadCloud } = await import('@/data/cloud/client');
    const cloud = await loadCloud();
    if (!cloud) return [];
    const { loadStoreCatalog } = await import('@/data/catalog/storeCatalog');
    const result = await loadStoreCatalog(cloud);
    return result.ok ? result.catalog.subjects : [];
  } catch {
    return [];
  }
}
