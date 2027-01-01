// Modelo de la ficha nueva de un curso. Funciones puras, sin React ni red. Un curso es la materia completa, sus
// unidades son los bloques y dentro van las clases. Los tres se venden como producto. Aquí se indexan los productos del
// catálogo, se decide qué muestra cada renglón (agregar, en tu carrito, ya lo tienes, incluido en otro) y se arma el
// resumen del carrito por curso y tipo. Los importes salen del catálogo ya cargado y son informativos, el total
// definitivo lo da el servidor en /carrito (quote_course_cart)
import { coveringAccess } from '@/data/catalog/coverage';
import type { AccessEntry } from '@/data/catalog/myCourses';
import type {
  StoreBlock,
  StoreCatalog,
  StoreLesson,
  StoreOffer,
  StoreSubject,
} from '@/data/catalog/storeCatalog';

export type ProductKind = 'lesson' | 'unit' | 'course';

/** Un producto del catálogo con lo que vende. Para una unidad va su bloque y para una clase su bloque y su clase */
export interface CatalogProduct {
  /** En minúsculas, como los guarda el carrito */
  productId: string;
  kind: ProductKind;
  title: string;
  priceMxn: number;
  accessMonths: number;
  subject: StoreSubject;
  block: StoreBlock | null;
  lesson: StoreLesson | null;
}

export type ProductIndex = ReadonlyMap<string, CatalogProduct>;

const key = (productId: string): string => productId.toLowerCase();

/** Todos los productos de un solo pago del catálogo, por id */
export function indexProducts(catalog: StoreCatalog): ProductIndex {
  const index = new Map<string, CatalogProduct>();
  const add = (
    offer: StoreOffer | null,
    kind: ProductKind,
    title: string,
    subject: StoreSubject,
    block: StoreBlock | null,
    lesson: StoreLesson | null,
  ) => {
    if (!offer) return;
    index.set(key(offer.productId), {
      productId: key(offer.productId),
      kind,
      title,
      priceMxn: offer.priceMxn,
      accessMonths: offer.accessMonths,
      subject,
      block,
      lesson,
    });
  };
  for (const subject of catalog.subjects) {
    add(subject.offer, 'course', subject.title, subject, null, null);
    for (const block of subject.blocks) {
      add(block.offer, 'unit', block.title, subject, block, null);
      for (const lesson of block.lessons)
        add(lesson.offer, 'lesson', lesson.title, subject, block, lesson);
    }
  }
  return index;
}

/** Los meses de acceso que dan todos estos productos, o null si alguno da otros o no se conoce */
export function sharedAccessMonths(
  products: Iterable<Pick<CatalogProduct, 'accessMonths'> | undefined>,
): number | null {
  const months = new Set([...products].map((product) => product?.accessMonths ?? null));
  const [only] = months;
  return months.size === 1 && only !== undefined ? only : null;
}

/**
 * Los productos que quedan incluidos en otro. El curso incluye sus unidades y sus clases, y la unidad sus clases. Es
 * la misma regla con la que el servidor rechaza un carrito por traslape (cart_overlap)
 */
export function productsCoveredBy(product: CatalogProduct): string[] {
  const offers: (StoreOffer | null)[] =
    product.kind === 'course'
      ? product.subject.blocks.flatMap((block) => [
          block.offer,
          ...block.lessons.map((lesson) => lesson.offer),
        ])
      : product.kind === 'unit' && product.block
        ? product.block.lessons.map((lesson) => lesson.offer)
        : [];
  return offers.flatMap((offer) => (offer ? [key(offer.productId)] : []));
}

/** Lo que el renglón de una clase, de una unidad o del curso ofrece hacer */
export type RowState =
  /** El alumno ya tiene acceso vigente */
  | { kind: 'owned' }
  /** Clase de muestra, se ve gratis */
  | { kind: 'sample' }
  /** Otro producto del carrito ya la incluye */
  | { kind: 'covered'; by: 'course' | 'unit' }
  /** Ya está en el carrito. Lleva su producto para poder quitarlo ahí mismo */
  | { kind: 'inCart'; productId: string }
  | { kind: 'add'; productId: string }
  /** No se vende suelta, pero sí dentro de la unidad o del curso */
  | { kind: 'onlyWith'; parent: 'course' | 'unit' }
  | { kind: 'unavailable' }
  /** Nada que decir. El renglón queda sin acción */
  | { kind: 'none' };

export interface RowContext {
  access: readonly AccessEntry[];
  now: Date;
  /** Los ids del carrito, en minúsculas */
  cart: readonly string[];
}

const inCart = (cart: readonly string[], offer: StoreOffer | null): boolean =>
  offer !== null && cart.includes(key(offer.productId));

export function courseState(subject: StoreSubject, context: RowContext): RowState {
  if (coveringAccess(context.access, { subjectId: subject.id }, context.now))
    return { kind: 'owned' };
  if (subject.offer && inCart(context.cart, subject.offer))
    return { kind: 'inCart', productId: subject.offer.productId };
  if (subject.offer) return { kind: 'add', productId: subject.offer.productId };
  return { kind: 'none' };
}

export function unitState(subject: StoreSubject, block: StoreBlock, context: RowContext): RowState {
  if (coveringAccess(context.access, { subjectId: subject.id, blockId: block.id }, context.now)) {
    return { kind: 'owned' };
  }
  if (inCart(context.cart, subject.offer)) return { kind: 'covered', by: 'course' };
  if (block.offer && inCart(context.cart, block.offer))
    return { kind: 'inCart', productId: block.offer.productId };
  if (block.offer) return { kind: 'add', productId: block.offer.productId };
  if (subject.offer) return { kind: 'onlyWith', parent: 'course' };
  // Una unidad sin precio cuyas clases sí se venden sueltas no necesita aviso, sus clases ya traen su enlace
  return block.lessons.some((lesson) => lesson.offer !== null)
    ? { kind: 'none' }
    : { kind: 'unavailable' };
}

export function lessonState(
  subject: StoreSubject,
  block: StoreBlock,
  lesson: StoreLesson,
  context: RowContext,
): RowState {
  const owned = coveringAccess(
    context.access,
    { subjectId: subject.id, blockId: block.id, lessonId: lesson.id },
    context.now,
  );
  if (owned) return { kind: 'owned' };
  if (lesson.isFreeSample) return { kind: 'sample' };
  if (inCart(context.cart, subject.offer)) return { kind: 'covered', by: 'course' };
  if (inCart(context.cart, block.offer)) return { kind: 'covered', by: 'unit' };
  if (lesson.offer && inCart(context.cart, lesson.offer))
    return { kind: 'inCart', productId: lesson.offer.productId };
  if (lesson.offer) return { kind: 'add', productId: lesson.offer.productId };
  if (block.offer) return { kind: 'onlyWith', parent: 'unit' };
  if (subject.offer) return { kind: 'onlyWith', parent: 'course' };
  return { kind: 'unavailable' };
}

/** Un renglón de la tabla En tu carrito. Lo del carrito agrupado por curso y por tipo de producto */
export interface CartSummaryRow {
  key: string;
  /** null cuando el catálogo público ya no trae esos productos */
  courseTitle: string | null;
  /** El nombre de lo que lleva cuando el renglón es de una sola cosa. Con dos o más va null y se nombra el curso */
  itemTitle: string | null;
  kind: ProductKind | null;
  quantity: number;
  /** null cuando no se conoce el precio. Lo calcula el servidor al pagar */
  amountMxn: number | null;
}

export interface CartSummary {
  rows: CartSummaryRow[];
  /** La suma de lo que sí tiene precio en el catálogo */
  totalMxn: number;
}

/** Suma en centavos, para que dos precios con decimales no dejen un total con fracciones raras */
const addMxn = (a: number, b: number): number => (Math.round(a * 100) + Math.round(b * 100)) / 100;

/**
 * El resumen del carrito. Un renglón por curso y tipo, en el orden en que entró el primero de cada grupo. Lo que el
 * catálogo no reconoce va junto al final, sin importe
 */
export function summarizeCart(ids: readonly string[], index: ProductIndex): CartSummary {
  const rows = new Map<string, CartSummaryRow>();
  let unknown = 0;
  let totalMxn = 0;
  for (const id of ids) {
    const product = index.get(key(id));
    if (!product) {
      unknown += 1;
      continue;
    }
    const rowKey = `${product.subject.id}:${product.kind}`;
    const row = rows.get(rowKey);
    rows.set(rowKey, {
      key: rowKey,
      courseTitle: product.subject.title,
      itemTitle: row ? null : product.title,
      kind: product.kind,
      quantity: (row?.quantity ?? 0) + 1,
      amountMxn: addMxn(row?.amountMxn ?? 0, product.priceMxn),
    });
    totalMxn = addMxn(totalMxn, product.priceMxn);
  }
  const list = [...rows.values()];
  if (unknown > 0) {
    list.push({
      key: 'unknown',
      courseTitle: null,
      itemTitle: null,
      kind: null,
      quantity: unknown,
      amountMxn: null,
    });
  }
  return { rows: list, totalMxn };
}

export type CourseScreenTab = 'syllabus' | 'instructor' | 'reviews';

export function parseCourseTab(
  value: string | null,
  available: readonly CourseScreenTab[],
): CourseScreenTab {
  return available.find((tab) => tab === value) ?? 'syllabus';
}
