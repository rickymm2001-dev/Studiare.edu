// Modelo de la pantalla Precios. Arma la hoja de un curso (curso completo, unidades y clases en orden) con el precio
// vigente de cada uno, lee lo que teclea el admin, propone la suma de las clases para la unidad y el curso, y decide
// qué se guarda. Funciones puras, sin React ni red. Ninguna cifra de precio vive aquí, todas salen de la base o de lo
// que teclea el admin
import type { AdminProduct } from '@/data/admin/courses/courseAdminApi';
import { parseMoneyInput } from '@/data/admin/courses/money';

export type SellKind = 'subject' | 'block' | 'lesson';

export type ContentStatus = 'draft' | 'published' | 'hidden';

export interface CatalogItem {
  id: string;
  title: string;
  /** Si el alumno lo ve. Lo que no está publicado no cuenta como precio faltante */
  status?: ContentStatus;
  /** Una clase de muestra se ve sin pagar, así que no necesita precio */
  isFreeSample?: boolean;
}

export interface PriceRow {
  /** kind:targetId, estable entre recargas */
  key: string;
  kind: SellKind;
  targetId: string;
  title: string;
  status: ContentStatus;
  /** El producto que lo vende, o null si todavía no se vende */
  product: AdminProduct | null;
  /** Precio vigente de un solo pago, o null */
  currentMxn: number | null;
  /** Para una clase, la unidad a la que pertenece */
  blockKey: string | null;
  /** Clase de muestra, que se ve sin pagar */
  free: boolean;
}

export interface CourseSheet {
  subjectId: string;
  title: string;
  rows: PriceRow[];
  units: number;
  lessons: number;
}

export const rowKey = (kind: SellKind, targetId: string) => `${kind}:${targetId}`;

const oneTime = (product: AdminProduct | null): number | null =>
  product?.prices.find((price) => price.billing === 'one_time')?.amountMxn ?? null;

function productIndex(products: readonly AdminProduct[]) {
  const map = new Map<string, AdminProduct>();
  for (const product of products) {
    if (product.kind === 'plan' || !product.targetId) continue;
    map.set(rowKey(product.kind, product.targetId), product);
  }
  return map;
}

export function buildSheet(
  subject: CatalogItem,
  blocks: readonly CatalogItem[],
  lessonsByBlock: ReadonlyMap<string, readonly CatalogItem[]>,
  products: readonly AdminProduct[],
): CourseSheet {
  const index = productIndex(products);
  const row = (kind: SellKind, item: CatalogItem, blockKey: string | null): PriceRow => {
    const key = rowKey(kind, item.id);
    const product = index.get(key) ?? null;
    return {
      key,
      kind,
      targetId: item.id,
      title: item.title,
      status: item.status ?? 'published',
      product,
      currentMxn: oneTime(product),
      blockKey,
      free: item.isFreeSample === true,
    };
  };
  const rows: PriceRow[] = [row('subject', subject, null)];
  let lessons = 0;
  for (const block of blocks) {
    const unit = row('block', block, null);
    rows.push(unit);
    for (const lesson of lessonsByBlock.get(block.id) ?? []) {
      rows.push(row('lesson', lesson, unit.key));
      lessons += 1;
    }
  }
  return { subjectId: subject.id, title: subject.title, rows, units: blocks.length, lessons };
}

/** Lo que muestra cada casilla al abrir el curso. El precio vigente tal cual, o vacío si no tiene */
export function initialEdits(sheet: CourseSheet): Record<string, string> {
  const edits: Record<string, string> = {};
  for (const row of sheet.rows)
    edits[row.key] = row.currentMxn === null ? '' : moneyText(row.currentMxn);
  return edits;
}

/** El monto como se teclea, con dos decimales solo si hacen falta */
export function moneyText(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** El precio que valdría el renglón con lo que dice su casilla, que nace con el vigente. Null si está vacía o mal escrita */
function effective(row: PriceRow, edits: Readonly<Record<string, string>>): number | null {
  const typed = (edits[row.key] ?? '').trim();
  if (typed === '') return null;
  return parseMoneyInput(typed);
}

/**
 * La suma de las clases publicadas de una unidad o de todo el curso, con lo tecleado. Solo si todas tienen precio,
 * para que nunca proponga una suma incompleta. Null para una clase o si falta alguna
 */
export function sumSuggestion(
  sheet: CourseSheet,
  row: PriceRow,
  edits: Readonly<Record<string, string>>,
): number | null {
  if (row.kind === 'lesson') return null;
  // Solo las publicadas, que son las que el alumno podría comprar una por una
  const lessons = sheet.rows.filter(
    (item) =>
      item.kind === 'lesson' &&
      item.status === 'published' &&
      !item.free &&
      (row.kind === 'subject' || item.blockKey === row.key),
  );
  if (lessons.length === 0) return null;
  let total = 0;
  for (const lesson of lessons) {
    const value = effective(lesson, edits);
    if (value === null) return null;
    total += value;
  }
  return round2(total);
}

export interface PriceChange {
  row: PriceRow;
  amountMxn: number;
}

export interface SheetReview {
  changes: PriceChange[];
  /** Renglones con un monto que no se puede leer */
  invalid: Set<string>;
}

/** Lo que cambia contra el precio vigente. Una casilla vacía no borra ningún precio, solo no cambia nada */
export function reviewSheet(
  sheet: CourseSheet,
  edits: Readonly<Record<string, string>>,
): SheetReview {
  const changes: PriceChange[] = [];
  const invalid = new Set<string>();
  for (const row of sheet.rows) {
    const typed = (edits[row.key] ?? '').trim();
    if (typed === '') continue;
    const value = parseMoneyInput(typed);
    if (value === null) {
      invalid.add(row.key);
      continue;
    }
    if (row.currentMxn === null || round2(value) !== round2(row.currentMxn)) {
      changes.push({ row, amountMxn: round2(value) });
    }
  }
  return { changes, invalid };
}

/**
 * Pone el mismo monto en las clases del curso, tal como lo tecleó el admin. Con onlyEmpty solo en las que tienen la
 * casilla vacía, para no pisar un precio que ya estaba
 */
export function applyToLessons(
  sheet: CourseSheet,
  edits: Readonly<Record<string, string>>,
  amount: string,
  onlyEmpty = false,
): Record<string, string> {
  const next = { ...edits };
  for (const row of sheet.rows) {
    if (row.kind !== 'lesson' || row.free) continue;
    if (onlyEmpty && (edits[row.key] ?? '').trim() !== '') continue;
    next[row.key] = amount.trim();
  }
  return next;
}

/**
 * Si guardar su precio lo pone a la venta. Lo que no se vende todavía y lo que está escondido sin precio, que es como
 * nacía todo lo creado con la pantalla anterior. Lo escondido que ya tenía precio se escondió a propósito y sigue así
 */
export const goesOnSale = (row: PriceRow): boolean =>
  row.product === null || (!row.product.visible && row.currentMxn === null);

/** Las clases que se venden. Las de muestra se ven sin pagar */
export const pricedLessons = (sheet: CourseSheet): number =>
  sheet.rows.filter((row) => row.kind === 'lesson' && !row.free).length;

/** Cuántas clases del curso tienen la casilla vacía, sin contar las de muestra */
export function emptyLessons(sheet: CourseSheet, edits: Readonly<Record<string, string>>): number {
  return sheet.rows.filter(
    (row) => row.kind === 'lesson' && !row.free && (edits[row.key] ?? '').trim() === '',
  ).length;
}

export type PriceWarning =
  | { kind: 'bigChange'; before: number }
  | { kind: 'moreThanLessons'; sum: number }
  | { kind: 'saving'; amount: number }
  | { kind: 'cheaperThanUnit'; name: string; amount: number }
  | { kind: 'farFromLessons'; typical: number };

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

/**
 * Avisos para que un monto mal escrito o incoherente se note antes de guardar. Un cambio de más del doble o de menos
 * de la mitad, una unidad o un curso que cuesta más que sus clases sueltas, un curso más barato que una de sus
 * unidades y una clase muy lejos de las demás del curso. saving es informativo, el ahorro del paquete
 */
export function rowWarnings(
  sheet: CourseSheet,
  row: PriceRow,
  edits: Readonly<Record<string, string>>,
): PriceWarning[] {
  const value = effective(row, edits);
  if (value === null) return [];
  const out: PriceWarning[] = [];
  if (row.currentMxn !== null && (value < row.currentMxn / 2 || value > row.currentMxn * 2)) {
    out.push({ kind: 'bigChange', before: row.currentMxn });
  }
  if (row.kind === 'lesson') {
    const others = sheet.rows
      .filter(
        (item) =>
          item.kind === 'lesson' &&
          !item.free &&
          item.key !== row.key &&
          item.status === 'published',
      )
      .map((item) => effective(item, edits))
      .filter((amount): amount is number => amount !== null);
    if (others.length >= 2) {
      const typical = round2(median(others));
      if (value < typical / 5 || value > typical * 5) out.push({ kind: 'farFromLessons', typical });
    }
    return out;
  }
  const sum = sumSuggestion(sheet, row, edits);
  if (sum !== null) {
    if (value > sum) out.push({ kind: 'moreThanLessons', sum });
    else if (value < sum) out.push({ kind: 'saving', amount: round2(sum - value) });
  }
  if (row.kind === 'subject') {
    for (const unit of sheet.rows) {
      if (unit.kind !== 'block' || unit.status !== 'published') continue;
      const amount = effective(unit, edits);
      if (amount !== null && amount > value) {
        out.push({ kind: 'cheaperThanUnit', name: unit.title, amount });
        break;
      }
    }
  }
  return out;
}

/** Los avisos que piden revisar, sin el ahorro, que es solo informativo */
export const needsReview = (warnings: readonly PriceWarning[]) =>
  warnings.filter((warning) => warning.kind !== 'saving');

const FALLBACK_MONTHS = 12;

/**
 * Los meses de acceso con los que se pone a la venta lo que todavía no se vende. Los más comunes entre lo que ya se
 * vende de este curso, si no los de toda la tienda. El admin los cambia después en Meses y
 * visibilidad
 */
export function defaultMonths(
  products: readonly AdminProduct[],
  sheet: CourseSheet | null,
): number {
  const inCourse = new Set(sheet?.rows.map((row) => row.key) ?? []);
  const pick = (list: readonly AdminProduct[]) => {
    const counts = new Map<number, number>();
    for (const product of list) {
      if (product.kind === 'plan' || !product.accessMonths) continue;
      counts.set(product.accessMonths, (counts.get(product.accessMonths) ?? 0) + 1);
    }
    let best: number | null = null;
    let bestCount = 0;
    for (const [months, count] of counts) {
      if (count > bestCount || (count === bestCount && best !== null && months > best)) {
        best = months;
        bestCount = count;
      }
    }
    return best;
  };
  const own = products.filter(
    (product) =>
      product.targetId && inCourse.has(rowKey(product.kind as SellKind, product.targetId)),
  );
  return pick(own) ?? pick(products) ?? FALLBACK_MONTHS;
}

export interface CourseStatus {
  subjectId: string;
  title: string;
  /** Lo publicado de este curso que todavía no tiene precio */
  missing: number;
  /** Lo publicado de este curso, con el curso completo */
  total: number;
}

/** Cuánto falta en toda la tienda, para la línea de resumen */
export function overallStatus(statuses: readonly CourseStatus[]) {
  const pending = statuses.filter((status) => status.missing > 0);
  return {
    missing: pending.reduce((total, status) => total + status.missing, 0),
    courses: pending.length,
    total: statuses.length,
  };
}

/**
 * Lo que el alumno ve y puede comprar, que es lo que necesita precio. Una clase publicada dentro de una unidad o de un
 * curso escondidos no se ve, así que no cuenta
 */
export function rowsOnSale(sheet: CourseSheet): PriceRow[] {
  const shown = new Set(
    sheet.rows.filter((row) => row.status === 'published').map((row) => row.key),
  );
  if (!shown.has(rowKey('subject', sheet.subjectId))) return [];
  return sheet.rows.filter(
    (row) => shown.has(row.key) && !row.free && (row.blockKey === null || shown.has(row.blockKey)),
  );
}

/** Cuánto le falta a cada curso, contando curso completo, unidades y clases que el alumno ve */
export function courseStatuses(sheets: readonly CourseSheet[]): CourseStatus[] {
  return sheets.map((sheet) => {
    const shown = rowsOnSale(sheet);
    return {
      subjectId: sheet.subjectId,
      title: sheet.title,
      total: shown.length,
      missing: shown.filter((row) => row.currentMxn === null).length,
    };
  });
}

export interface SearchHit {
  key: string;
  subjectId: string;
  title: string;
  /** El curso, para una unidad o una clase */
  context: string | null;
  kind: SellKind;
}

const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/**
 * Sugerencias mientras se escribe. Cursos primero, después unidades y clases, con las que empiezan por lo escrito
 * antes que las que solo lo contienen. Sin acentos ni mayúsculas. Incluye lo que todavía no se vende
 */
export function searchPrices(
  query: string,
  sheets: readonly CourseSheet[],
  limit = 8,
): SearchHit[] {
  const needle = fold(query);
  if (needle.length < 2) return [];
  const rankOf = (title: string, base: number) => {
    const folded = fold(title);
    if (folded.startsWith(needle)) return base;
    if (folded.split(/\s+/).some((word) => word.startsWith(needle))) return base + 1;
    return folded.includes(needle) ? base + 2 : -1;
  };
  const base = { subject: 0, block: 3, lesson: 6 } as const;
  const hits: (SearchHit & { rank: number })[] = [];
  for (const sheet of sheets) {
    for (const row of sheet.rows) {
      const rank = rankOf(row.title, base[row.kind]);
      if (rank < 0) continue;
      hits.push({
        key: row.key,
        subjectId: sheet.subjectId,
        title: row.title,
        context: row.kind === 'subject' ? null : sheet.title,
        kind: row.kind,
        rank,
      });
    }
  }
  return hits
    .sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title, 'es'))
    .slice(0, limit)
    .map((hit) => ({
      key: hit.key,
      subjectId: hit.subjectId,
      title: hit.title,
      context: hit.context,
      kind: hit.kind,
    }));
}
