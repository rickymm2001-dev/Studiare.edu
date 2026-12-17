// Posiciones de la marca de agua del reproductor (C1, 4.1 del plan de pregrado). Función pura. Da tres o cuatro
// puntos repartidos por el video, y en cada paso (tick) cada punto salta a otro cuadrante, así la marca cambia de
// lugar sin quedarse nunca en el mismo rincón. Las posiciones son porcentajes de la esquina superior izquierda del
// texto, y se mantienen dentro de un margen para que el texto no se salga del marco. Es determinista por semilla
// y paso, así se prueba sin reloj

export interface WatermarkPoint {
  /** Índice del punto, estable entre pasos, para que React lo reconozca */
  id: number;
  /** Porcentaje del ancho, de la esquina izquierda del texto */
  x: number;
  /** Porcentaje del alto, de la parte de arriba del texto */
  y: number;
}

// Área segura en porcentaje. La marca queda a 12 % o más de los bordes izquierdo y superior, a 12 % del derecho
// (el texto se ajusta a ese límite con max-width en el componente) y arriba del 72 %, así nunca cae en la franja
// de controles ni en la esquina inferior derecha de pantalla completa. Tampoco se sale a 390 px de ancho
export const WATERMARK_SAFE = { left: 12, right: 88, top: 12, bottom: 72 } as const;
const COLUMNS: readonly [number, number][] = [
  [12, 32],
  [40, 56],
];
const ROWS_FOUR: readonly [number, number][] = [
  [12, 36],
  [46, 66],
];
const BANDS_THREE: readonly [number, number][] = [
  [12, 28],
  [38, 52],
  [58, 68],
];

/** Hash FNV-1a de 32 bits */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value >>> 0;
}

/** Generador mulberry32. Devuelve números entre 0 y 1 */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (range: readonly [number, number], unit: number) =>
  Math.round((range[0] + (range[1] - range[0]) * unit) * 10) / 10;

/**
 * Los puntos de la marca en un paso. count es 3 o 4 (otro valor se ajusta a ese rango). En el paso siguiente cada
 * punto está en otra zona, así que se mueve al menos medio cuadrante
 */
export function watermarkPoints(seed: string, tick: number, count = 4): WatermarkPoint[] {
  const total = count <= 3 ? 3 : 4;
  const step = Math.max(0, Math.floor(tick));
  const points: WatermarkPoint[] = [];
  for (let id = 0; id < total; id += 1) {
    const next = random(hash(`${seed}|${String(step)}|${String(id)}`));
    // La zona gira con el paso, así ningún punto repite zona en dos pasos seguidos
    const zone = (id + step) % total;
    if (total === 4) {
      const column = COLUMNS[zone % 2] ?? COLUMNS[0] ?? [12, 32];
      const row = ROWS_FOUR[Math.floor(zone / 2)] ?? ROWS_FOUR[0] ?? [12, 36];
      points.push({ id, x: between(column, next()), y: between(row, next()) });
    } else {
      const band = BANDS_THREE[zone] ?? BANDS_THREE[0] ?? [12, 28];
      points.push({ id, x: between([12, 56], next()), y: between(band, next()) });
    }
  }
  return points;
}

/**
 * El texto de la marca. Solo el correo del alumno (17 de diciembre de 2026, pedido de Ricardo, antes llevaba también
 * el código opaco). El servidor sigue mandando el código y aquí queda de respaldo. Si el correo llegara vacío, la
 * marca muestra el código, porque la vigilancia de la marca detiene el video cuando un punto no tiene texto
 */
export function watermarkText(email: string, code: string): string {
  const mail = email.trim();
  return mail !== '' ? mail : code.trim();
}
