// El tono de cada materia de pregrado, seis azules de la marca escalonados y un grafito. Una materia lleva siempre el
// mismo en toda la app, y el tono nunca va solo, siempre junto a su icono o su nombre. El avance no usa el tono, va en
// cielo como en todas partes. Las clases van completas para que Tailwind las encuentre. Es el equivalente de
// src/ui/branches.ts, que es de las ramas del ENARM
export type SubjectTone = 1 | 2 | 3 | 4 | 5 | 6;

/** Grafito, para lo que no es de una materia, como lo propio del alumno */
export const NEUTRAL_TONE: SubjectTone = 6;

export const SUBJECT_TONE_CLASSES: Record<
  SubjectTone,
  { tile: string; chip: string; solid: string; stroke: string; border: string }
> = {
  1: {
    tile: 'bg-tone-1-soft text-tone-1-ink',
    chip: 'bg-tone-1-soft text-tone-1-ink',
    solid: 'bg-tone-1',
    stroke: 'stroke-tone-1',
    border: 'border-tone-1',
  },
  2: {
    tile: 'bg-tone-2-soft text-tone-2-ink',
    chip: 'bg-tone-2-soft text-tone-2-ink',
    solid: 'bg-tone-2',
    stroke: 'stroke-tone-2',
    border: 'border-tone-2',
  },
  3: {
    tile: 'bg-tone-3-soft text-tone-3-ink',
    chip: 'bg-tone-3-soft text-tone-3-ink',
    solid: 'bg-tone-3',
    stroke: 'stroke-tone-3',
    border: 'border-tone-3',
  },
  4: {
    tile: 'bg-tone-4-soft text-tone-4-ink',
    chip: 'bg-tone-4-soft text-tone-4-ink',
    solid: 'bg-tone-4',
    stroke: 'stroke-tone-4',
    border: 'border-tone-4',
  },
  5: {
    tile: 'bg-tone-5-soft text-tone-5-ink',
    chip: 'bg-tone-5-soft text-tone-5-ink',
    solid: 'bg-tone-5',
    stroke: 'stroke-tone-5',
    border: 'border-tone-5',
  },
  6: {
    tile: 'bg-tone-6-soft text-tone-6-ink',
    chip: 'bg-tone-6-soft text-tone-6-ink',
    solid: 'bg-tone-6',
    stroke: 'stroke-tone-6',
    border: 'border-tone-6',
  },
};

/** Por cómo empieza el slug de la materia. Lo más largo va primero, porque anatomia-ii también empieza con anatomia-i */
const BY_PREFIX: readonly (readonly [string, SubjectTone])[] = [
  ['anatomia-ii', 2],
  ['anatomia-2', 2],
  ['anatomia', 1],
  ['bioquimica', 3],
  ['biologia', 4],
  ['fisiologia', 5],
  ['investigacion', 6],
];

/**
 * El tono de una materia por su slug. Las que ya conocemos tienen el suyo fijo, como en la maqueta aprobada. Una materia
 * nueva recibe uno que sale de su propio slug, así es el mismo en todas las pantallas sin guardarlo en ningún lado
 */
export function subjectTone(slug: string | null | undefined): SubjectTone {
  if (!slug) return NEUTRAL_TONE;
  const known = BY_PREFIX.find(([prefix]) => slug.startsWith(prefix));
  if (known) return known[1];
  let sum = 0;
  for (const letter of slug) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 9973;
  // Del 1 al 5. El grafito se queda para lo que no es de una materia
  return ((sum % 5) + 1) as SubjectTone;
}
