// Los seis datos opcionales del perfil del instructor (migración 20270117000001_instructor_extras.sql, lámina 7 del PPT
// de vistas). Viven en una sola columna jsonb. La base limpia los espacios, quita los vacíos y pide de 2 a 300 letras
import { z } from 'zod';

export const EXTRA_KEYS = [
  'education',
  'specialty',
  'teaching',
  'achievements',
  'motivation',
  'availability',
] as const;
export type ExtraKey = (typeof EXTRA_KEYS)[number];

/** Solo trae los datos que tienen texto */
export type InstructorExtras = Partial<Record<ExtraKey, string>>;

export const EXTRA_MAX = 300;

/**
 * Lee lo que manda la base. Una base sin la migración no manda la llave y da un objeto vacío. Una llave que no
 * conocemos se ignora, y un dato que no es texto se descarta
 */
export const ExtrasSchema = z
  .unknown()
  .optional()
  .transform((value): InstructorExtras => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
    const out: InstructorExtras = {};
    for (const key of EXTRA_KEYS) {
      const item = (value as Record<string, unknown>)[key];
      if (typeof item === 'string' && item.trim() !== '') out[key] = item;
    }
    return out;
  });

/** Lo que se manda a guardar. Sin espacios de sobra y sin datos vacíos */
export function cleanExtras(extras: InstructorExtras): InstructorExtras {
  const out: InstructorExtras = {};
  for (const key of EXTRA_KEYS) {
    const value = extras[key]?.replace(/\s+/g, ' ').trim() ?? '';
    if (value !== '') out[key] = value;
  }
  return out;
}

/** Si dos juegos de datos dicen lo mismo una vez limpios */
export function sameExtras(a: InstructorExtras, b: InstructorExtras): boolean {
  const left = cleanExtras(a);
  const right = cleanExtras(b);
  return EXTRA_KEYS.every((key) => left[key] === right[key]);
}
