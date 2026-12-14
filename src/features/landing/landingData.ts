// Lecturas públicas de la portada. Sin sesión, con la llave pública. El cliente de la nube y la capa de datos se
// bajan con import dinámico para que no entren al JavaScript inicial. Cualquier fallo lanza, y la sección que lo
// pide lo pinta como error sin romper la página. Los precios salen de la base, nunca de aquí
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import type { PlanOffer } from '@/data/commerce/coursePlans';
import { listCourses, type Course } from '@/features/catalog/model';

export type LoadLandingCatalog = () => Promise<StoreCatalog>;
export type LoadLandingPlans = () => Promise<PlanOffer[]>;

/** Cuántas tarjetas muestra la portada, una fila. La última se cede al curso próximo si hay uno */
export const FEATURED_COURSES = 3;

export const loadLandingCatalog: LoadLandingCatalog = async () => {
  const { loadCloud } = await import('@/data/cloud/client');
  const cloud = await loadCloud();
  if (!cloud) throw new Error('Sin servidor configurado');
  const { loadStoreCatalog } = await import('@/data/catalog/storeCatalog');
  const result = await loadStoreCatalog(cloud);
  if (!result.ok) throw new Error('No se pudo leer el catálogo');
  return result.catalog;
};

export const loadLandingPlans: LoadLandingPlans = async () => {
  const { loadCloud } = await import('@/data/cloud/client');
  const cloud = await loadCloud();
  if (!cloud) throw new Error('Sin servidor configurado');
  const { loadPlanOffers } = await import('@/data/commerce/coursePlans');
  const result = await loadPlanOffers(cloud);
  if (!result.ok) throw new Error('No se pudieron leer los planes');
  return result.offers;
};

/** Los cursos de la portada, en el orden recomendado del catálogo y con los que se venden primero */
export function pickFeaturedCourses(catalog: StoreCatalog, max = FEATURED_COURSES): Course[] {
  const courses = listCourses(catalog);
  const forSale = courses.filter((course) => course.block.offer !== null);
  const rest = courses.filter((course) => course.block.offer === null);
  return [...forSale, ...rest].slice(0, max);
}

/** El precio por clase de un curso. El menor de sus clases en venta, y si no todas cuestan igual se dice desde */
export function lessonPriceOf(course: Course): { priceMxn: number; from: boolean } | null {
  const prices = course.block.lessons.flatMap((lesson) =>
    lesson.offer ? [lesson.offer.priceMxn] : [],
  );
  if (prices.length === 0) return null;
  const lowest = Math.min(...prices);
  return { priceMxn: lowest, from: prices.some((price) => price !== lowest) };
}
