// Lo que la caja Tu carrito dice del seguimiento de cada curso que lleva (láminas 5, 6 y 8 del PPT de vistas que Ricardo
// editó el 16 de diciembre de 2026). Los renglones Gratis de la asesoría por WhatsApp y de las sesiones semanales, y uno
// de tres mensajes según cuánto del curso tendría el alumno con lo que ya tiene y lo que lleva. Funciones puras. Lo que
// de verdad abre el WhatsApp y el Meet lo decide siempre la base. Un curso sin enlace de sesión guardado solo lleva el
// renglón del WhatsApp y ningún mensaje, porque los tres hablan de la sesión en vivo
import {
  coveragePct,
  lessonTotal,
  lessonsToLive,
  supportTier,
  type SupportCover,
  type SupportTier,
} from '@/engines/courseSupport';
import type { StoreSubject } from '@/data/catalog/storeCatalog';
import type { ProductIndex } from '@/features/catalog/next/CourseScreenModel';
import { coverFromProduct } from './model';

export type CartSupportMessage =
  /** Lleva el curso completo, o con lo que ya tiene llega al 100 % */
  | { kind: 'full' }
  /** Ya alcanza la sesión semanal. savedLessons es lo que ahorraría con el curso completo, en clases */
  | { kind: 'group'; savedLessons: number }
  /** Solo WhatsApp. missingLessons es cuántas clases le faltan para la sesión semanal */
  | { kind: 'whatsapp'; missingLessons: number };

export interface CartSupportNote {
  subjectId: string;
  subjectTitle: string;
  tier: SupportTier;
  /** null si el curso no tiene sesión en vivo. Entonces no hay nada que anunciar ni a qué empujar */
  message: CartSupportMessage | null;
}

/** Las materias que el carrito toca, en el orden en que aparecen */
export function cartSubjects(ids: readonly string[], index: ProductIndex): StoreSubject[] {
  const seen = new Map<string, StoreSubject>();
  for (const id of ids) {
    const product = index.get(id.toLowerCase());
    if (product && !seen.has(product.subject.id)) seen.set(product.subject.id, product.subject);
  }
  return [...seen.values()];
}

/**
 * Cuántas clases equivale lo que se ahorra con el curso completo frente a comprar todas sus clases una por una a su
 * precio. Si las clases tienen precios distintos se usa su promedio. 0 si no hay con qué comparar o no hay ahorro
 */
export function savedLessons(subject: StoreSubject): number {
  const course = subject.offer?.priceMxn ?? null;
  const prices = subject.blocks.flatMap((block) =>
    block.lessons.flatMap((lesson) => (lesson.offer ? [lesson.offer.priceMxn] : [])),
  );
  const total = lessonTotal(subject);
  if (course === null || prices.length === 0 || total === 0) return 0;
  const average = prices.reduce((sum, value) => sum + value, 0) / prices.length;
  if (average <= 0) return 0;
  return Math.max(0, Math.floor((average * total - course) / average));
}

/** La nota de una materia, o null si el carrito no le suma nada */
export function cartSupportNote(
  subject: StoreSubject,
  ids: readonly string[],
  index: ProductIndex,
  owned: readonly SupportCover[],
  liveThresholdPct: number,
  hasLive = true,
): CartSupportNote | null {
  const extra: SupportCover[] = [];
  for (const id of ids) {
    const product = index.get(id.toLowerCase());
    if (product?.subject.id !== subject.id) continue;
    const cover = coverFromProduct(product);
    if (cover) extra.push(cover);
  }
  if (extra.length === 0) return null;
  const covers = [...owned, ...extra];
  const pct = coveragePct(subject, covers);
  const tier = supportTier(pct, liveThresholdPct);
  if (tier === 'none') return null;
  if (!hasLive) {
    return { subjectId: subject.id, subjectTitle: subject.title, tier: 'whatsapp', message: null };
  }
  const message: CartSupportMessage =
    pct >= 100
      ? { kind: 'full' }
      : tier === 'group'
        ? { kind: 'group', savedLessons: savedLessons(subject) }
        : { kind: 'whatsapp', missingLessons: lessonsToLive(subject, covers, liveThresholdPct) };
  return { subjectId: subject.id, subjectTitle: subject.title, tier, message };
}
