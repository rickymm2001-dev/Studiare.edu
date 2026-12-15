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
