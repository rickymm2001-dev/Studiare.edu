// Qué cubre un acceso o un producto del carrito, en la forma del motor del seguimiento. Funciones puras
import type { AccessEntry } from '@/data/catalog/myCourses';
import type { SupportCover } from '@/engines/courseSupport';
import type { CatalogProduct } from '@/features/catalog/next/CourseScreenModel';

/** Los accesos vigentes al momento, como coberturas */
export function coversFromAccess(rows: readonly AccessEntry[], now: Date): SupportCover[] {
  const covers: SupportCover[] = [];
  for (const row of rows) {
    if (Date.parse(row.startsAt) > now.getTime() || Date.parse(row.endsAt) <= now.getTime())
      continue;
    if (row.scope === 'all_courses') covers.push({ scope: 'all_courses' });
    else if (row.scope === 'subject' && row.subjectId)
      covers.push({ scope: 'subject', subjectId: row.subjectId });
    else if (row.scope === 'block' && row.blockId)
      covers.push({ scope: 'block', blockId: row.blockId });
    else if (row.scope === 'lesson' && row.lessonId)
      covers.push({ scope: 'lesson', lessonId: row.lessonId });
  }
  return covers;
}

/** Lo que cubriría un producto del carrito */
export function coverFromProduct(product: CatalogProduct): SupportCover | null {
  if (product.kind === 'course') return { scope: 'subject', subjectId: product.subject.id };
  if (product.kind === 'unit' && product.block)
    return { scope: 'block', blockId: product.block.id };
  if (product.kind === 'lesson' && product.lesson)
    return { scope: 'lesson', lessonId: product.lesson.id };
  return null;
}
