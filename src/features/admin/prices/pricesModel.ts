// Modelo de la pantalla Precios. Arma la hoja de un curso (curso completo, unidades y clases en orden) con el precio
// vigente de cada uno, lee lo que teclea el admin, propone la suma de las clases para la unidad y el curso, y decide
// qué se guarda. Funciones puras, sin React ni red. Ninguna cifra de precio vive aquí, todas salen de la base o de lo
// que teclea el admin
import type { AdminProduct } from '@/data/admin/courses/courseAdminApi';
import { parseMoneyInput } from '@/data/admin/courses/money';

export type SellKind = 'subject' | 'block' | 'lesson';

/** Pendiente es lo que el instructor mandó y todavía no apruebas. El alumno no lo ve */
export type ContentStatus = 'draft' | 'pending' | 'published' | 'hidden';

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

const resting = new Intl.NumberFormat('es-MX', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** El monto de una casilla en reposo, con miles y centavos, como 8,765.00. Lo que no se puede leer se queda como está */
export function restingMoney(typed: string): string {
  const value = parseMoneyInput(typed);
  return value === null ? typed : resting.format(value);
}

/** Lo publicado y lo que espera aprobación. Un borrador del instructor o algo oculto no */
const willSell = (row: PriceRow) => row.status === 'published' || row.status === 'pending';

/** Por qué no la ve el alumno en la tienda. self es que está oculta, unit es que lo está la unidad que la contiene */
export function hiddenBy(sheet: CourseSheet, row: PriceRow): 'self' | 'unit' | null {
  if (row.status === 'hidden') return 'self';
  const unit = row.blockKey === null ? null : sheet.rows.find((item) => item.key === row.blockKey);
  return unit?.status === 'hidden' ? 'unit' : null;
}

/** Cuántas clases del curso están ocultas, solas o con su unidad */
export const hiddenLessons = (sheet: CourseSheet): number =>
  sheet.rows.filter((row) => row.kind === 'lesson' && hiddenBy(sheet, row) !== null).length;

const round2 = (value: number) => Math.round(value * 100) / 100;

/** El precio que valdría el renglón con lo que dice su casilla, que nace con el vigente. Null si está vacía o mal escrita */
function effective(row: PriceRow, edits: Readonly<Record<string, string>>): number | null {
  const typed = (edits[row.key] ?? '').trim();
  if (typed === '') return null;
  return parseMoneyInput(typed);
}

/** Qué entra en la suma de una unidad o de un curso y qué se queda fuera, para poder decirlo en la pantalla */
export interface SumDetail {
  /** La suma, o null si falta el precio de alguna o no hay ninguna que sumar */
  amountMxn: number | null;
  /** Todas sus clases */
  total: number;
  /** Las que entran en la suma */
  counted: number;
  /** De las que entran, las que todavía no tienen precio */
  missing: number;
  /** Las que se ven sin pagar */
  samples: number;
  /** Las que el alumno no ve en la tienda, por ellas mismas o porque su unidad está oculta */
  hidden: number;
  drafts: number;
}

/**
 * La suma de las clases de una unidad o de todo el curso, con lo tecleado. Cuenta las publicadas y las que esperan
 * aprobación, que son las que el alumno podrá comprar una por una. En el curso tampoco cuenta las de una unidad que no se
 * vende. Solo da una cifra si todas tienen precio, para que nunca proponga una suma incompleta. Null para una clase
 */
export function sumDetail(
  sheet: CourseSheet,
  row: PriceRow,
  edits: Readonly<Record<string, string>>,
): SumDetail | null {
  if (row.kind === 'lesson') return null;
  const units = new Map(
    sheet.rows.filter((item) => item.kind === 'block').map((item) => [item.key, item]),
  );
  const out: SumDetail = {
    amountMxn: null,
    total: 0,
    counted: 0,
    missing: 0,
    samples: 0,
    hidden: 0,
    drafts: 0,
  };
  let sum = 0;
  for (const item of sheet.rows) {
    if (item.kind !== 'lesson' || (row.kind === 'block' && item.blockKey !== row.key)) continue;
    out.total += 1;
    const unit = row.kind === 'subject' ? units.get(item.blockKey ?? '') : undefined;
    const status = unit && !willSell(unit) ? unit.status : item.status;
    if (status === 'hidden') out.hidden += 1;
    else if (status === 'draft') out.drafts += 1;
    else if (item.free) out.samples += 1;
    else {
      out.counted += 1;
      const value = effective(item, edits);
      if (value === null) out.missing += 1;
      else sum += value;
    }
  }
  if (out.counted > 0 && out.missing === 0) out.amountMxn = round2(sum);
  return out;
}

/** Solo la cifra de la suma, o null si no hay */
export const sumSuggestion = (
  sheet: CourseSheet,
  row: PriceRow,
  edits: Readonly<Record<string, string>>,
): number | null => sumDetail(sheet, row, edits)?.amountMxn ?? null;

export interface PriceChange {
  row: PriceRow;
  /** El precio nuevo, o null si solo cambian los meses */
  amountMxn: number | null;
  /** Los meses con los que queda, o null si siguen los que tenía */
  months: number | null;
}

export interface SheetReview {
  changes: PriceChange[];
  /** Renglones con un monto que no se puede leer */
  invalid: Set<string>;
}

/** Los meses de acceso que se teclean, de 1 a 36. Null si no se pueden leer */
export function parseMonths(value: string): number | null {
  if (!/^\d{1,2}$/.test(value.trim())) return null;
  const months = Number(value);
  return months >= 1 && months <= 36 ? months : null;
}

/**
 * Lo que cambia contra lo vigente, en precio y en meses. Una casilla vacía no borra ningún precio, solo no cambia nada.
 * Los meses de algo que todavía no se vende van con su precio, y sin precio no se guardan
 */
export function reviewSheet(
  sheet: CourseSheet,
  edits: Readonly<Record<string, string>>,
  monthEdits: Readonly<Record<string, string>> = {},
): SheetReview {
  const changes: PriceChange[] = [];
  const invalid = new Set<string>();
  for (const row of sheet.rows) {
    const typed = (edits[row.key] ?? '').trim();
    const value = typed === '' ? null : parseMoneyInput(typed);
    const typedMonths = monthEdits[row.key];
    const months = typedMonths === undefined ? null : parseMonths(typedMonths);
    if ((typed !== '' && value === null) || (typedMonths !== undefined && months === null)) {
      invalid.add(row.key);
      continue;
    }
    const amountMxn =
      value !== null && (row.currentMxn === null || round2(value) !== round2(row.currentMxn))
        ? round2(value)
        : null;
    const newMonths =
      months !== null && months !== row.product?.accessMonths && (row.product || amountMxn !== null)
        ? months
        : null;
    if (amountMxn !== null || newMonths !== null)
      changes.push({ row, amountMxn, months: newMonths });
  }
  return { changes, invalid };
}

/** El mismo precio en todas las clases que se venden. Solo las que hoy tienen otro, o ninguno */
export function samePriceChanges(sheet: CourseSheet, amountMxn: number): PriceChange[] {
  return sheet.rows
    .filter(
      (row) =>
        row.kind === 'lesson' &&
        !row.free &&
        (row.currentMxn === null || round2(row.currentMxn) !== round2(amountMxn)),
    )
    .map((row) => ({ row, amountMxn: round2(amountMxn), months: null }));
}

/** Los mismos meses en todo lo que ya se vende del curso */
export function sameMonthsChanges(sheet: CourseSheet, months: number): PriceChange[] {
  return sheet.rows
    .filter((row) => row.product !== null && row.product.accessMonths !== months)
    .map((row) => ({ row, amountMxn: null, months }));
}

/** El valor que comparten todos, 'mixed' si hay varios, o null si ninguno tiene */
function shared(values: readonly (number | null | undefined)[]): number | 'mixed' | null {
  const known = new Set(values.filter((value): value is number => typeof value === 'number'));
  if (known.size === 0) return null;
  const [only] = known;
  return known.size > 1 || only === undefined ? 'mixed' : only;
}

/** El precio que tienen hoy las clases del curso */
export const lessonPrice = (sheet: CourseSheet) =>
  shared(
    sheet.rows.filter((row) => row.kind === 'lesson' && !row.free).map((row) => row.currentMxn),
  );

/** Los meses de acceso que tiene hoy lo que se vende del curso */
export const courseMonths = (sheet: CourseSheet) =>
  shared(sheet.rows.map((row) => row.product?.accessMonths));

/** Si todas las clases de un renglón son de muestra, ninguna o algunas */
export function sampleState(sheet: CourseSheet, row: PriceRow): boolean | 'mixed' {
  if (row.kind === 'lesson') return row.free;
  const lessons = sheet.rows.filter(
    (item) => item.kind === 'lesson' && (row.kind === 'subject' || item.blockKey === row.key),
  );
  const free = lessons.filter((item) => item.free).length;
  if (free === 0) return false;
  return free === lessons.length ? true : 'mixed';
}

/** Las clases que el instructor mandó y esperan tu sí */
export const pendingLessons = (sheet: CourseSheet): number =>
  sheet.rows.filter((row) => row.kind === 'lesson' && row.status === 'pending').length;

/** Si hay algo por aprobar en el curso, aunque sea solo el curso o una unidad */
export const hasPending = (sheet: CourseSheet): boolean =>
  sheet.rows.some((row) => row.status === 'pending');

/**
 * Si guardar su precio lo pone a la venta. Lo que no se vende todavía y lo que está escondido sin precio, que es como
 * nacía todo lo creado con la pantalla anterior. Lo escondido que ya tenía precio se escondió a propósito y sigue así
 */
export const goesOnSale = (row: PriceRow): boolean =>
  row.product === null || (!row.product.visible && row.currentMxn === null);

/** Las clases que se venden. Las de muestra se ven sin pagar */
export const pricedLessons = (sheet: CourseSheet): number =>
  sheet.rows.filter((row) => row.kind === 'lesson' && !row.free).length;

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
        (item) => item.kind === 'lesson' && !item.free && item.key !== row.key && willSell(item),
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
      if (unit.kind !== 'block' || !willSell(unit)) continue;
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
 * vende de este curso, si no los de toda la tienda. El admin los cambia en la columna Visibilidad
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
  /** Clases que esperan aprobación */
  pending: number;
  /** Si el alumno ve el curso */
  published: boolean;
  /** Aprobado y fuera de la tienda */
  hidden: boolean;
  /** Clases ocultas, solas o con su unidad */
  hiddenLessons: number;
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
    const status = sheet.rows.find((row) => row.kind === 'subject')?.status;
    return {
      subjectId: sheet.subjectId,
      title: sheet.title,
      total: shown.length,
      missing: shown.filter((row) => row.currentMxn === null).length,
      pending: pendingLessons(sheet),
      published: status === 'published',
      hidden: status === 'hidden',
      hiddenLessons: hiddenLessons(sheet),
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
