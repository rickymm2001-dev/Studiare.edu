// Marcas parejas de un eje que empieza en cero. Funciones puras

const STEPS = [1, 2, 2.5, 5, 10];

/** El paso redondo más chico con el que el máximo cabe en los espacios que hay */
export function niceStep(max: number, intervals: number, whole = false): number {
  const raw = Math.max(max, 0) / intervals;
  if (raw <= 0) return 1;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = STEPS.map((size) => size * base).find((size) => size >= raw - raw * 1e-9);
  const value = step ?? raw;
  if (!whole) return value;
  // Los alumnos se cuentan de uno en uno, así que un eje de alumnos nunca lleva medias marcas
  return Math.max(1, Number.isInteger(value) ? value : Math.ceil(value));
}

/** Las marcas de cero al tope, siempre con los mismos espacios, para que dos ejes compartan renglones */
export function axisTicks(max: number, intervals: number, whole = false): number[] {
  const step = niceStep(max, intervals, whole);
  return Array.from({ length: intervals + 1 }, (_, index) => index * step);
}

/** De cuántas en cuántas etiquetas se escriben para que no se encimen */
export function labelEvery(count: number, width: number, minGap: number): number {
  if (count <= 1 || width <= 0) return 1;
  return Math.max(1, Math.ceil((count * minGap) / width));
}

/** Lo que mide a lo más una letra de un eje de 11 px */
const LETTER = 6.4;

/** Dónde va una etiqueta centrada en su punto. Junto a la orilla izquierda se recorre lo justo para que no se corte */
export const labelStart = (x: number, label: string): number =>
  Math.max(x, (label.length * LETTER) / 2);

/**
 * Cuánto lugar pide una etiqueta bajo un eje de 11 px, según la más larga. La última va pegada a
 * la orilla y la anterior centrada en su punto, así que entre las dos cabe una y media. Las cortas van cada 64, como siempre
 */
export const labelGap = (labels: readonly string[]): number =>
  Math.max(64, Math.max(0, ...labels.map((label) => label.length)) * LETTER * 1.5 + 6);

/**
 * Marcas de un eje que no empieza en cero, para una línea que muestra cómo se movió un valor. Cubren del mínimo al
 * máximo con pasos redondos. Un valor que nunca es negativo no abre marcas bajo cero
 */
export function spanTicks(min: number, max: number, intervals: number): number[] {
  if (max <= min) {
    // Una línea plana va a media altura, con una marca arriba y otra abajo
    const step = niceStep(Math.abs(max) / 2 || 1, 1);
    const low = min >= 0 ? Math.max(0, min - step) : min - step;
    return [low, max + step];
  }
  const step = niceStep(max - min, intervals);
  const first = Math.floor(min / step + 1e-9);
  const last = Math.ceil(max / step - 1e-9);
  return Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step);
}

/** Un número para una coordenada, con un decimal */
export const coord = (value: number): string => String(Math.round(value * 10) / 10);
