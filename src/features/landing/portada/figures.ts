// Las cifras de la portada, todas en un solo lugar. Las dos del equipo parten de una base que dio Ricardo (1 de enero de
// 2027), cinco años dando clase y 800 alumnos. Los años suben solos cada 1 de enero. Las clases, las unidades y las
// materias se cuentan del catálogo que la portada ya cargó, así que siempre dicen lo publicado. Las horas de video no
// salen porque la suma de las duraciones del catálogo da más de lo que hay de verdad
import type { StoreCatalog } from '@/data/catalog/storeCatalog';

/** El día desde el que se cuentan los años dando clase. Sale de los cinco que dijo Ricardo en enero de 2027 */
export const TEACHING_SINCE = '2022-01-01';

/** Los alumnos que el equipo ha acompañado. Para subir la cifra se cambia aquí y en ningún otro lado */
export const STUDENTS_BASE = 800;

const MEXICO_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mexico_City',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Años cumplidos desde la fecha base, con el día de la Ciudad de México */
export function teachingYears(now: Date = new Date(), since: string = TEACHING_SINCE): number {
  const today = MEXICO_DAY.format(now);
  const years = Number(today.slice(0, 4)) - Number(since.slice(0, 4));
  return Math.max(today.slice(5) >= since.slice(5) ? years : years - 1, 0);
}

export interface CatalogFigures {
  subjects: number;
  units: number;
  lessons: number;
}

/** Lo publicado hoy. Solo cuentan las materias que ya traen unidades. Sin nada publicado es null y no se pinta un cero */
export function catalogFigures(catalog: StoreCatalog | null): CatalogFigures | null {
  const subjects = catalog?.subjects.filter((subject) => subject.blocks.length > 0) ?? [];
  const units = subjects.flatMap((subject) => subject.blocks);
  const lessons = units.reduce((sum, unit) => sum + unit.lessons.length, 0);
  if (lessons === 0) return null;
  return { subjects: subjects.length, units: units.length, lessons };
}
