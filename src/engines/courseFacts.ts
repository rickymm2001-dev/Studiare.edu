// Lo que la ficha de un curso dice de sí misma, sacado del catálogo ya cargado. Funciones puras, sin React ni red.
// Dos cuentas. Cuánto dura (por clase, por unidad y el curso completo) y cuánto se ahorra quien compra el curso
// completo frente a comprarlo por partes. Ningún precio vive aquí, todos llegan como dato desde product_prices.
//
// Una duración capturada mal no se muestra ni se suma. En la base hay una clase con 133860 segundos (37 horas) por un
// error de captura, y sumarla le pondría a su unidad y a su curso un total que nadie puede cumplir. Una clase de más de
// cuatro horas no existe en este catálogo, así que ese es el tope

/** Tope de una clase. Arriba de esto la duración se toma como un error de captura */
export const MAX_LESSON_SECONDS = 4 * 60 * 60;

/** La duración de una clase si es creíble. null si falta, si no es un número, si es 0 o menos, o si pasa del tope */
export function saneLessonSeconds(seconds: number | null | undefined): number | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
  if (seconds <= 0 || seconds > MAX_LESSON_SECONDS) return null;
  return seconds;
}

export interface DurationTotal {
  /** La suma de las duraciones creíbles */
  seconds: number;
  /** Cuántas clases entraron a la suma */
  counted: number;
  /** Cuántas clases quedaron fuera por no traer duración o traer una que no es creíble */
  missing: number;
}

export function sumLessonSeconds(values: readonly (number | null | undefined)[]): DurationTotal {
  let seconds = 0;
  let counted = 0;
  for (const value of values) {
    const sane = saneLessonSeconds(value);
    if (sane === null) continue;
    seconds += sane;
    counted += 1;
  }
  return { seconds, counted, missing: values.length - counted };
}

/** Lo mínimo de un curso para medir cuánto dura */
export interface CourseDurationShape {
  blocks: readonly {
    id: string;
    lessons: readonly { durationSeconds: number | null }[];
  }[];
}

export interface CourseDurations {
  course: DurationTotal;
  /** El total de cada unidad, por su id */
  units: ReadonlyMap<string, DurationTotal>;
}

export function courseDurations(subject: CourseDurationShape): CourseDurations {
  const units = new Map<string, DurationTotal>();
  const all: (number | null)[] = [];
  for (const block of subject.blocks) {
    const values = block.lessons.map((lesson) => lesson.durationSeconds);
    units.set(block.id, sumLessonSeconds(values));
    all.push(...values);
  }
  return { course: sumLessonSeconds(all), units };
}

export interface BundleSaving {
  /** Lo que cuestan las partes compradas una por una */
  separateMxn: number;
  /** La diferencia con el paquete. Siempre mayor que 0 */
  savedMxn: number;
  /** El porcentaje entero, redondeado hacia abajo para no prometer de más. Puede ser 0 con un ahorro muy chico */
  percent: number;
  /** Cuántas partes se compararon */
  parts: number;
}

const toCents = (mxn: number): number => Math.round(mxn * 100);

/**
 * Cómo sale un paquete frente a sus partes. Separa dos casos que no son lo mismo
 * - unavailable. No hay comparación pareja, porque el paquete no se vende, no hay partes o alguna parte no se vende suelta
 * - none. Sí hay comparación y el paquete no sale más barato. Comprar por partes cuesta lo mismo (partsCheaper false) o
 *   menos (partsCheaper true)
 * - saving. El paquete sale más barato que sus partes
 */
export type BundleComparison =
  | { kind: 'unavailable' }
  | { kind: 'none'; partsCheaper: boolean }
  | { kind: 'saving'; saving: BundleSaving };

/** Compara un paquete con sus partes. Suma en centavos */
export function compareBundle(
  bundleMxn: number | null | undefined,
  partsMxn: readonly (number | null | undefined)[],
): BundleComparison {
  if (typeof bundleMxn !== 'number' || !Number.isFinite(bundleMxn) || bundleMxn <= 0) {
    return { kind: 'unavailable' };
  }
  if (partsMxn.length === 0) return { kind: 'unavailable' };
  let separate = 0;
  for (const part of partsMxn) {
    if (typeof part !== 'number' || !Number.isFinite(part) || part <= 0) {
      return { kind: 'unavailable' };
    }
    separate += toCents(part);
  }
  const saved = separate - toCents(bundleMxn);
  if (saved <= 0) return { kind: 'none', partsCheaper: saved < 0 };
  return {
    kind: 'saving',
    saving: {
      separateMxn: separate / 100,
      savedMxn: saved / 100,
      percent: Math.floor((100 * saved) / separate),
      parts: partsMxn.length,
    },
  };
}

/**
 * El ahorro de un paquete frente a sus partes. null si el paquete no se vende, si no hay partes, si alguna parte no se
 * vende suelta (la comparación no sería pareja) o si el paquete no sale más barato. Para saber cuál de esos casos fue,
 * compareBundle
 */
export function bundleSaving(
  bundleMxn: number | null | undefined,
  partsMxn: readonly (number | null | undefined)[],
): BundleSaving | null {
  const result = compareBundle(bundleMxn, partsMxn);
  return result.kind === 'saving' ? result.saving : null;
}

interface PricedOffer {
  priceMxn: number;
}

/** Lo mínimo de un curso para comparar su precio completo con el de sus partes */
export interface CourseSavingShape {
  offer: PricedOffer | null;
  blocks: readonly {
    offer: PricedOffer | null;
    lessons: readonly { offer: PricedOffer | null; isFreeSample: boolean }[];
  }[];
}

export interface CourseSaving extends BundleSaving {
  /** Contra qué se comparó. Clase por clase, y si las clases no se venden todas sueltas, unidad por unidad */
  basis: 'lessons' | 'units';
}

/**
 * Lo que se ahorra con el curso completo. Primero contra comprar clase por clase. Las clases de muestra se ven gratis,
 * así que no cuentan como gasto. Si alguna clase no se vende suelta se compara contra las unidades que traen clases.
 *
 * Que una clase no se venda suelta no es lo mismo que no haya ahorro. Si las clases sí se venden todas y juntas salen
 * igual o más baratas que el curso, no hay ahorro que decir, aunque las unidades salgan más caras. Antes ese caso caía
 * a la comparación por unidades y la ficha prometía un ahorro que el alumno no tenía, porque comprar clase por clase le
 * salía más barato. Al revés solo pesa si las unidades salen más baratas que el curso. Entonces tampoco se dice nada
 * frente a las clases, porque comprar por unidades le sale mejor. Si las unidades cuestan justo lo mismo que el curso
 * (un curso de una sola unidad, por ejemplo) el ahorro frente a las clases sigue siendo cierto y se dice.
 *
 * null si ninguna de las dos comparaciones se puede hacer pareja, si el curso no sale más barato que las clases que sí
 * se venden todas o si las unidades salen más baratas que el curso
 */
export function courseSaving(subject: CourseSavingShape): CourseSaving | null {
  if (!subject.offer) return null;
  const price = subject.offer.priceMxn;
  const paidLessons = subject.blocks.flatMap((block) =>
    block.lessons.filter((lesson) => !lesson.isFreeSample),
  );
  const byLesson = compareBundle(
    price,
    paidLessons.map((lesson) => lesson.offer?.priceMxn ?? null),
  );
  const units = subject.blocks.filter((block) => block.lessons.length > 0);
  const byUnit = compareBundle(
    price,
    units.map((block) => block.offer?.priceMxn ?? null),
  );
  if (byLesson.kind === 'none') return null;
  if (byUnit.kind === 'none' && byUnit.partsCheaper) return null;
  if (byLesson.kind === 'saving') return { ...byLesson.saving, basis: 'lessons' };
  if (byUnit.kind === 'saving') return { ...byUnit.saving, basis: 'units' };
  return null;
}
