// Cuánto ahorra el alumno con lo que lleva en el carrito y a cuántas clases equivale. Funciones puras. El ahorro junta
// dos cosas,
// lo que baja el cupón (lo dice el servidor en la cotización) y lo que cuesta menos una unidad o un curso completo que
// sus clases por separado (sale de los precios vigentes de la tienda). Es informativo. Lo que se cobra lo decide siempre
// el servidor y nada de aquí entra en el total
import type { StoreBlock, StoreCatalog } from '@/data/catalog/storeCatalog';

export interface CatalogEntry {
  title: string;
  priceMxn: number;
  /** Lo que cuesta su contenido comprado por separado. Null en una clase o si algo no se vende suelto */
  separateMxn: number | null;
  /** Cuántas clases de pago trae. Las de muestra no cuentan porque se ven gratis */
  paidLessons: number;
  /** Los productos del catálogo que ya lo incluyen */
  insideOf: string[];
}

export interface CartSavings {
  totalMxn: number;
  /** Por llevar la unidad o el curso completo en vez de sus clases por separado */
  bundleMxn: number;
  couponMxn: number;
  /** A cuántas clases equivale. Null si no alcanza para una o no se sabe cuánto vale una clase */
  lessons: LessonsWorth | null;
}

export interface LessonsWorth {
  /** Clases enteras, hacia abajo para no exagerar */
  count: number;
  /** El ahorro da justo ese número y no un poco más */
  exact: boolean;
  /** Lo que vale en promedio una clase de este carrito a precio normal */
  lessonMxn: number;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Las clases de una unidad compradas una por una. Las de muestra no cuentan porque se ven gratis. Solo si todas tienen
 * precio, igual que en Cursos y precios, para no comparar contra una suma incompleta
 */
function lessonsTotal(block: StoreBlock): number | null {
  const paid = block.lessons.filter((lesson) => !lesson.isFreeSample);
  if (paid.length === 0) return null;
  let total = 0;
  for (const lesson of paid) {
    if (!lesson.offer) return null;
    total += lesson.offer.priceMxn;
  }
  return round2(total);
}

const paidIn = (block: StoreBlock): number =>
  block.lessons.filter((lesson) => !lesson.isFreeSample).length;

/** Todo lo que se vende en la tienda, por el id de su producto */
export function indexCatalog(catalog: StoreCatalog): Map<string, CatalogEntry> {
  const map = new Map<string, CatalogEntry>();
  for (const subject of catalog.subjects) {
    const subjectId = subject.offer ? [subject.offer.productId] : [];
    let separate: number | null = 0;
    for (const block of subject.blocks) {
      const blockId = block.offer ? [block.offer.productId] : [];
      const loose = lessonsTotal(block);
      if (block.offer) {
        map.set(block.offer.productId, {
          title: block.title,
          priceMxn: block.offer.priceMxn,
          separateMxn: loose,
          paidLessons: paidIn(block),
          insideOf: subjectId,
        });
      }
      for (const lesson of block.lessons) {
        if (!lesson.offer) continue;
        map.set(lesson.offer.productId, {
          title: lesson.title,
          priceMxn: lesson.offer.priceMxn,
          separateMxn: null,
          paidLessons: 1,
          insideOf: [...blockId, ...subjectId],
        });
      }
      // Una unidad sin clases de pago no suma ni estorba. Si sus clases no se venden sueltas, cuenta su propio precio
      if (block.lessons.every((lesson) => lesson.isFreeSample)) continue;
      const part: number | null = loose ?? block.offer?.priceMxn ?? null;
      separate = separate === null || part === null ? null : separate + part;
    }
    if (subject.offer) {
      map.set(subject.offer.productId, {
        title: subject.title,
        priceMxn: subject.offer.priceMxn,
        separateMxn: separate === null || separate === 0 ? null : round2(separate),
        paidLessons: subject.blocks.reduce((sum, block) => sum + paidIn(block), 0),
        insideOf: [],
      });
    }
  }
  return map;
}

/** El ahorro de lo que se va a pagar. Null si no hay ninguno, para no pintar un cero */
export function cartSavings(
  lines: readonly { productId: string; listMxn: number }[],
  entries: ReadonlyMap<string, CatalogEntry>,
  couponMxn: number,
): CartSavings | null {
  const inCart = new Set(lines.map((line) => line.productId));
  let bundle = 0;
  let worth = 0;
  let lessons = 0;
  for (const line of lines) {
    const entry = entries.get(line.productId);
    // Si el curso que la incluye también va en el carrito, sus clases y su ahorro ya están contados ahí
    if (!entry || entry.insideOf.some((id) => inCart.has(id))) continue;
    const normal = entry.separateMxn ?? line.listMxn;
    bundle += Math.max(0, normal - line.listMxn);
    worth += normal;
    lessons += entry.paidLessons;
  }
  const bundleMxn = round2(bundle);
  const coupon = round2(Math.max(0, couponMxn));
  const totalMxn = round2(bundleMxn + coupon);
  if (totalMxn <= 0) return null;
  return {
    totalMxn,
    bundleMxn,
    couponMxn: coupon,
    lessons: lessons > 0 ? lessonsWorth(totalMxn, worth / lessons) : null,
  };
}

/** Cuántas clases se pagan con ese monto. El margen absorbe los centavos de un promedio que no cierra */
export function lessonsWorth(amountMxn: number, lessonMxn: number): LessonsWorth | null {
  if (lessonMxn <= 0) return null;
  const ratio = amountMxn / lessonMxn;
  const count = Math.floor(ratio + 0.005);
  if (count < 1) return null;
  return { count, exact: Math.abs(ratio - count) < 0.005, lessonMxn: Math.round(lessonMxn) };
}
