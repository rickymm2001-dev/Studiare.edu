// Cargadores por omisión de las pantallas de la tienda. Cada pantalla los recibe por props para probarse sin
// red. Con el cliente de la nube sin bajar todavía, lo bajan. Sin servidor configurado devuelven un fallo
import type { SupabaseClient } from '@supabase/supabase-js';
import { getCloud, loadCloud } from '@/data/cloud/client';
import {
  loadMyAccess,
  loadMyCourseLessons,
  loadMyOrders,
  type MyAccessResult,
  type MyCourseLessonsResult,
  type MyOrdersResult,
} from '@/data/catalog/myCourses';
import {
  loadLessonMaterials,
  downloadLessonFile,
  type DownloadResult,
  type LessonMaterialsResult,
} from '@/data/catalog/lessonMaterials';
import { loadStoreCatalog, type StoreCatalogResult } from '@/data/catalog/storeCatalog';

export async function cloudOrLoad(): Promise<SupabaseClient | null> {
  return getCloud() ?? (await loadCloud());
}

export type LoadCatalog = () => Promise<StoreCatalogResult>;
export type LoadAccess = () => Promise<MyAccessResult>;
export type LoadCourseLessons = () => Promise<MyCourseLessonsResult>;
export type LoadOrders = () => Promise<MyOrdersResult>;
export type LoadMaterials = (lessonId: string) => Promise<LessonMaterialsResult>;
export type DownloadFile = (assetId: string) => Promise<DownloadResult>;

export const defaultLoadCatalog: LoadCatalog = async () => {
  const cloud = await cloudOrLoad();
  return cloud ? loadStoreCatalog(cloud) : { ok: false, reason: 'failed' };
};
export const defaultLoadAccess: LoadAccess = async () => {
  const cloud = await cloudOrLoad();
  return cloud ? loadMyAccess(cloud) : { ok: false, reason: 'unauthorized' };
};
export const defaultLoadCourseLessons: LoadCourseLessons = async () => {
  const cloud = await cloudOrLoad();
  return cloud ? loadMyCourseLessons(cloud) : { ok: false, reason: 'unauthorized' };
};
export const defaultLoadOrders: LoadOrders = async () => {
  const cloud = await cloudOrLoad();
  return cloud ? loadMyOrders(cloud) : { ok: false, reason: 'unauthorized' };
};
export const defaultLoadMaterials: LoadMaterials = async (lessonId) => {
  const cloud = await cloudOrLoad();
  return cloud ? loadLessonMaterials(cloud, lessonId) : { ok: false, reason: 'failed' };
};
export const defaultDownloadFile: DownloadFile = async (assetId) => {
  const cloud = await cloudOrLoad();
  return cloud ? downloadLessonFile(cloud, assetId) : { ok: false, reason: 'failed' };
};
