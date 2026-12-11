// Palabras que no cuentan como nombre ni apellido, «María de la Luz» da ML y no MD
const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y']);

/** Una o dos letras del alias. Dos palabras dan dos iniciales y una palabra sus dos primeras letras */
export function initialsOf(name: string): string {
  const all = name.trim().split(/\s+/).filter(Boolean);
  const named = all.filter((part) => !PARTICLES.has(part.toLowerCase()));
  const parts = named.length > 0 ? named : all;
  const letters =
    parts.length > 1
      ? `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`
      : (parts[0] ?? '').slice(0, 2);
  return letters.toUpperCase();
}
