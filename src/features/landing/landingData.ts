// Lecturas públicas de la portada. Sin sesión, con la llave pública. El cliente de la nube y la capa de datos se
// bajan con import dinámico para que no entren al JavaScript inicial. Cualquier fallo lanza, y la sección que lo
// pide lo pinta como error sin romper la página. Los precios salen de la base, nunca de aquí
import type { StoreCatalog, StoreOffer, StoreSubject } from '@/data/catalog/storeCatalog';
import type { PlanOffer } from '@/data/commerce/coursePlans';

export type LoadLandingCatalog = () => Promise<StoreCatalog>;
export type LoadLandingPlans = () => Promise<PlanOffer[]>;

/** Cuántas tarjetas muestra la portada, una fila. La última es siempre la materia o el curso próximo */
export const FEATURED_CARDS = 3;

/** Las materias que Ricardo pidió ver en la portada, en este orden. Si falta alguna, entran las que siguen */
export const FEATURED_SUBJECT_SLUGS: readonly string[] = [
  'biologia-celular-y-molecular',
  'bioquimica',
];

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

/** Las materias de la portada. Primero las pedidas y luego, si faltan, las demás con las que se venden por delante */
export function pickFeaturedSubjects(
  catalog: StoreCatalog,
  max = FEATURED_CARDS - 1,
): StoreSubject[] {
  const withCourses = catalog.subjects.filter((subject) => subject.blocks.length > 0);
  const asked = FEATURED_SUBJECT_SLUGS.flatMap((slug) =>
    withCourses.filter((subject) => subject.slug === slug),
  );
  const others = withCourses.filter((subject) => !asked.includes(subject));
  const forSale = others.filter((subject) => subjectPrices(subject).any);
  const rest = others.filter((subject) => !subjectPrices(subject).any);
  return [...asked, ...forSale, ...rest].slice(0, Math.max(max, 0));
}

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

/** Una materia de la franja de la portada. La que todavía no abre lleva soon y va a su registro anticipado */
export interface BandSubject {
  key: string;
  title: string;
  soon: boolean;
  /** El slug de la materia publicada, o el del curso próximo */
  slug: string;
}

const sameTitle = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/**
 * Las materias de la franja, sacadas de lo que el servidor tiene hoy. Primero las publicadas que ya traen unidades,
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
    }));
  const taken = new Set(published.map((subject) => sameTitle(subject.title)));
  const soon: BandSubject[] = [];
  for (const course of upcoming) {
    const title = sameTitle(course.title);
    if (taken.has(title)) continue;
    taken.add(title);
    soon.push({ key: `soon:${course.slug}`, title: course.title, soon: true, slug: course.slug });
  }
  return [...published, ...soon];
}
