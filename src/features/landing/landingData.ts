// Lecturas públicas de la portada. Sin sesión, con la llave pública. El cliente de la nube y la capa de datos se
// bajan con import dinámico para que no entren al JavaScript inicial. Cualquier fallo lanza, y la sección que lo
// pide lo pinta como error sin romper la página. Los precios salen de la base, nunca de aquí
import type { StoreCatalog, StoreOffer, StoreSubject } from '@/data/catalog/storeCatalog';
import type { PlanOffer } from '@/data/commerce/coursePlans';

export type LoadLandingCatalog = () => Promise<StoreCatalog>;
export type LoadLandingPlans = () => Promise<PlanOffer[]>;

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

export interface LowestPrice {
  priceMxn: number;
  /** Hay más de un precio, así que se dice desde */
  from: boolean;
}

/** El menor precio de una lista de ofertas, o null si ninguna se vende */
export function lowestPrice(offers: readonly (StoreOffer | null)[]): LowestPrice | null {
  const prices = offers.flatMap((offer) => (offer ? [offer.priceMxn] : []));
  if (prices.length === 0) return null;
  const lowest = Math.min(...prices);
  return { priceMxn: lowest, from: prices.some((price) => price !== lowest) };
}

/** Lo que cuesta una materia. Por clase, por bloque y completa, cada uno si se vende. Todo sale del catálogo */
export function subjectPrices(subject: StoreSubject): {
  lesson: LowestPrice | null;
  block: LowestPrice | null;
  full: StoreOffer | null;
  lessons: number;
  any: boolean;
} {
  const lessons = subject.blocks.flatMap((block) => block.lessons);
  const lesson = lowestPrice(lessons.map((item) => item.offer));
  const block = lowestPrice(subject.blocks.map((item) => item.offer));
  return {
    lesson,
    block,
    full: subject.offer,
    lessons: lessons.length,
    any: lesson !== null || block !== null || subject.offer !== null,
  };
}

/** Una materia de la portada. La que todavía no abre lleva soon y va a su registro anticipado */
export interface BandSubject {
  key: string;
  title: string;
  soon: boolean;
  /** El slug de la materia publicada, o el del curso próximo */
  slug: string;
  /** Lo que trae hoy, contado del catálogo. En cero si todavía no abre */
  lessons: number;
  units: number;
}

const sameTitle = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/**
 * Las materias de la portada, sacadas de lo que el servidor tiene hoy. Primero las publicadas que ya traen unidades,
 * en el orden del catálogo, y luego los cursos anunciados como próximos. Un curso próximo que ya está publicado con el
 * mismo nombre no se repite
 */
export function bandSubjects(
  catalog: StoreCatalog,
  upcoming: readonly { slug: string; title: string }[],
): BandSubject[] {
  const published: BandSubject[] = catalog.subjects
    .filter((subject) => subject.blocks.length > 0)
    .map((subject) => ({
      key: subject.id,
      title: subject.title,
      soon: false,
      slug: subject.slug,
      lessons: subject.blocks.reduce((sum, block) => sum + block.lessons.length, 0),
      units: subject.blocks.length,
    }));
  const taken = new Set(published.map((subject) => sameTitle(subject.title)));
  const soon: BandSubject[] = [];
  for (const course of upcoming) {
    const title = sameTitle(course.title);
    if (taken.has(title)) continue;
    taken.add(title);
    soon.push({
      key: `soon:${course.slug}`,
      title: course.title,
      soon: true,
      slug: course.slug,
      lessons: 0,
      units: 0,
    });
  }
  return [...published, ...soon];
}

/**
 * Los meses de acceso que dan las ofertas del catálogo, si todas dan los mismos. Con duraciones distintas, sin ofertas o
 * sin catálogo es null, y la portada dice que cada curso trae la suya
 */
export function sharedAccessMonths(catalog: StoreCatalog | null): number | null {
  if (!catalog) return null;
  const months = new Set(
    catalog.subjects.flatMap((subject) =>
      [
        subject.offer,
        ...subject.blocks.flatMap((block) => [
          block.offer,
          ...block.lessons.map((lesson) => lesson.offer),
        ]),
      ].flatMap((offer) => (offer ? [offer.accessMonths] : [])),
    ),
  );
  const [only] = months;
  return months.size === 1 && only !== undefined ? only : null;
}
