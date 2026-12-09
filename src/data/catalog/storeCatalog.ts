// La vitrina de la tienda (C2). Lee con las columnas de vitrina las materias, los bloques y las clases
// publicados, y los productos visibles con su precio vigente de un solo pago, y arma un árbol. Sirve con y sin
// sesión, porque anon ya lee lo publicado (F1). Con sesión, un instructor o un admin verían también borradores,
// así que cada lectura filtra por estado publicado, y solo cuelga lo que tiene toda su cadena publicada.
//
// Ningún precio vive en el código. El monto sale de current_product_prices, que cambia el admin. Cada nodo
// lleva su oferta (offer) o null si no se vende. Con select * las tablas fallan por permisos de columna, por
// eso aquí se listan las columnas
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { CatalogSlugSchema } from '@/data/schemas/catalog';
import { MoneyMxnSchema } from '@/data/schemas/commerce';

/** Lo que se paga una vez por un producto y cuántos meses de acceso da */
export interface StoreOffer {
  productId: string;
  priceMxn: number;
  accessMonths: number;
}

export interface StoreLesson {
  id: string;
  blockId: string;
  title: string;
  description: string;
  durationSeconds: number | null;
  position: number;
  isFreeSample: boolean;
  offer: StoreOffer | null;
}

export interface StoreBlock {
  id: string;
  subjectId: string;
  slug: string;
  title: string;
  description: string;
  position: number;
  offer: StoreOffer | null;
  lessons: StoreLesson[];
}

export interface StoreSubject {
  id: string;
  slug: string;
  title: string;
  description: string;
  position: number;
  offer: StoreOffer | null;
  blocks: StoreBlock[];
}

export interface StoreCatalog {
  subjects: StoreSubject[];
}

export type StoreCatalogResult =
  { ok: true; catalog: StoreCatalog } | { ok: false; reason: 'failed' };

const SubjectColumns = z.object({
  id: z.uuid(),
  slug: CatalogSlugSchema,
  title: z.string(),
  description: z.string(),
  position: z.int().min(0),
});
const BlockColumns = z.object({
  id: z.uuid(),
  subject_id: z.uuid(),
  slug: CatalogSlugSchema,
  title: z.string(),
  description: z.string(),
  position: z.int().min(0),
});
const LessonColumns = z.object({
  id: z.uuid(),
  block_id: z.uuid(),
  title: z.string(),
  description: z.string(),
  duration_seconds: z.int().min(0).nullable(),
  position: z.int().min(0),
  is_free_sample: z.boolean(),
});
const ProductColumns = z.object({
  id: z.uuid(),
  kind: z.enum(['lesson', 'block', 'subject', 'plan']),
  lesson_id: z.uuid().nullable(),
  block_id: z.uuid().nullable(),
  subject_id: z.uuid().nullable(),
  access_months: z.int().min(1).max(36).nullable(),
});
const PriceColumns = z.object({
  product_id: z.uuid(),
  amount_mxn: MoneyMxnSchema.refine((value) => value > 0),
});

/** Columnas de vitrina. Las mismas que concede F1 a anon, sin instructor_id ni legacy_key */
const SUBJECT_SELECT = 'id, slug, title, description, position';
const BLOCK_SELECT = 'id, subject_id, slug, title, description, position';
const LESSON_SELECT =
  'id, block_id, title, description, duration_seconds, position, is_free_sample';
const PRODUCT_SELECT = 'id, kind, lesson_id, block_id, subject_id, access_months';
const PRICE_SELECT = 'product_id, amount_mxn';

const byPosition = <T extends { position: number; title: string }>(a: T, b: T): number =>
  a.position - b.position || a.title.localeCompare(b.title, 'es');

export async function loadStoreCatalog(cloud: SupabaseClient): Promise<StoreCatalogResult> {
  try {
    const [subjects, blocks, lessons, products, prices] = await Promise.all([
      cloud.from('subjects').select(SUBJECT_SELECT).eq('status', 'published'),
      cloud.from('blocks').select(BLOCK_SELECT).eq('status', 'published'),
      cloud.from('lessons').select(LESSON_SELECT).eq('status', 'published'),
      cloud.from('products').select(PRODUCT_SELECT).eq('visible', true),
      cloud.from('current_product_prices').select(PRICE_SELECT).eq('billing', 'one_time'),
    ]);
    if (subjects.error || blocks.error || lessons.error || products.error || prices.error) {
      return { ok: false, reason: 'failed' };
    }
    const parsed = {
      subjects: z.array(SubjectColumns).safeParse(subjects.data),
      blocks: z.array(BlockColumns).safeParse(blocks.data),
      lessons: z.array(LessonColumns).safeParse(lessons.data),
      products: z.array(ProductColumns).safeParse(products.data),
      prices: z.array(PriceColumns).safeParse(prices.data),
    };
    if (
      !parsed.subjects.success ||
      !parsed.blocks.success ||
      !parsed.lessons.success ||
      !parsed.products.success ||
      !parsed.prices.success
    ) {
      return { ok: false, reason: 'failed' };
    }

    const priceOf = new Map(parsed.prices.data.map((row) => [row.product_id, row.amount_mxn]));
    // Un producto vende una clase, un bloque o una materia. Los planes no son de esta vitrina
    const offerOf = new Map<string, StoreOffer>();
    for (const product of parsed.products.data) {
      const target =
        product.kind === 'lesson'
          ? product.lesson_id
          : product.kind === 'block'
            ? product.block_id
            : product.kind === 'subject'
              ? product.subject_id
              : null;
      const price = priceOf.get(product.id);
      if (target === null || price === undefined || product.access_months === null) continue;
      offerOf.set(`${product.kind}:${target}`, {
        productId: product.id,
        priceMxn: price,
        accessMonths: product.access_months,
      });
    }

    const lessonsByBlock = new Map<string, StoreLesson[]>();
    for (const row of parsed.lessons.data) {
      const lesson: StoreLesson = {
        id: row.id,
        blockId: row.block_id,
        title: row.title,
        description: row.description,
        durationSeconds: row.duration_seconds,
        position: row.position,
        isFreeSample: row.is_free_sample,
        offer: offerOf.get(`lesson:${row.id}`) ?? null,
      };
      lessonsByBlock.set(row.block_id, [...(lessonsByBlock.get(row.block_id) ?? []), lesson]);
    }
    const blocksBySubject = new Map<string, StoreBlock[]>();
    for (const row of parsed.blocks.data) {
      const block: StoreBlock = {
        id: row.id,
        subjectId: row.subject_id,
        slug: row.slug,
        title: row.title,
        description: row.description,
        position: row.position,
        offer: offerOf.get(`block:${row.id}`) ?? null,
        lessons: (lessonsByBlock.get(row.id) ?? []).sort(byPosition),
      };
      blocksBySubject.set(row.subject_id, [...(blocksBySubject.get(row.subject_id) ?? []), block]);
    }
    const subjectsOut: StoreSubject[] = parsed.subjects.data
      .map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.description,
        position: row.position,
        offer: offerOf.get(`subject:${row.id}`) ?? null,
        blocks: (blocksBySubject.get(row.id) ?? []).sort(byPosition),
      }))
      .sort(byPosition);
    return { ok: true, catalog: { subjects: subjectsOut } };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export function findSubject(catalog: StoreCatalog, slug: string): StoreSubject | null {
  return catalog.subjects.find((subject) => subject.slug === slug) ?? null;
}

export function findBlock(
  catalog: StoreCatalog,
  subjectSlug: string,
  blockSlug: string,
): { subject: StoreSubject; block: StoreBlock } | null {
  const subject = findSubject(catalog, subjectSlug);
  const block = subject?.blocks.find((candidate) => candidate.slug === blockSlug);
  return subject && block ? { subject, block } : null;
}

export function findLesson(
  catalog: StoreCatalog,
  lessonId: string,
): { subject: StoreSubject; block: StoreBlock; lesson: StoreLesson } | null {
  for (const subject of catalog.subjects) {
    for (const block of subject.blocks) {
      const lesson = block.lessons.find((candidate) => candidate.id === lessonId);
      if (lesson) return { subject, block, lesson };
    }
  }
  return null;
}
