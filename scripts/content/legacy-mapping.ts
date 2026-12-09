// Mapeo de los cursos del panel viejo a materia y bloque (8.1 del plan de pregrado), como datos.
// El generador lee la tabla 8.1 del propio plan y escribe un archivo JSON fuera del repo. Ese archivo es el
// que edita Paco para resolver los dudosos, y la conversión solo lo lee. Aquí no hay reglas de negocio de
// cada curso, solo el lector de la tabla y las revisiones de que el archivo cuadra con los datos.
import { createHash } from 'node:crypto';
import { MappingFileSchema, type LegacyCourse, type MappingFile } from './legacy-schema.ts';
import { cleanTitle, slugify } from './legacy-util.ts';

export class MappingError extends Error {
  override name = 'MappingError';
}

export interface PlanRow {
  subject: string;
  blocks: { title: string; courses: string[] }[];
}

/** Los dudosos de 8.1 que son de un curso. El plan los da en prosa, así que aquí van transcritos */
export const PLAN_DOUBTFUL: Record<string, string> = {
  '16': 'Título X, probable basura',
  '66': 'Título Prueba, probable basura',
  '59': 'Título adicional, sin tema claro',
  '42': 'Video adicional, sin tema claro',
  '60': 'Parece una versión nueva del curso 28',
  '63': 'Temas selectos CHOS 2, privado y sin categoría',
  '64': 'Aspectos Hem, privado y sin categoría',
  '10': 'Privado con materia inferida por el título',
  '23': 'Privado con materia inferida por el título',
};

export const PRIVATE_QUESTION = {
  id: 'publicar-privados',
  question: 'Los cursos privados del panel viejo se publican o siguen escondidos',
  answer: null,
} as const;

/** Lee la tabla de la sección 8.1. Bloques separados por coma y cursos de cada bloque separados por punto */
export function parsePlanTable(markdown: string): PlanRow[] {
  const start = markdown.search(/^###\s+8\.1\b/m);
  if (start < 0) throw new MappingError('El plan no trae la sección 8.1');
  const rest = markdown.slice(start).split('\n').slice(1);
  const rows: PlanRow[] = [];
  let inTable = false;
  for (const line of rest) {
    if (/^#{1,3}\s/.test(line)) break;
    if (!line.startsWith('|')) {
      if (inTable) break;
      continue;
    }
    inTable = true;
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length !== 3 || /^-+$/.test(cells[0] ?? '') || cells[0] === 'Materia') continue;
    const [subject, blocksCell, coursesCell] = cells as [string, string, string];
    const titles = blocksCell.split(',').map(cleanTitle).filter(Boolean);
    const groups = coursesCell
      .split(/\.\s*/)
      .map((group) => group.trim())
      .filter(Boolean)
      .map((group) => group.split(/\s*,\s*/).filter(Boolean));
    if (titles.length !== groups.length) {
      throw new MappingError(
        `La materia ${subject} trae ${titles.length} bloques y ${groups.length} grupos de cursos`,
      );
    }
    for (const group of groups) {
      for (const cid of group) {
        if (!/^\d+$/.test(cid)) throw new MappingError(`Id de curso inválido en ${subject}`);
      }
    }
    rows.push({ subject, blocks: titles.map((title, i) => ({ title, courses: groups[i] ?? [] })) });
  }
  if (rows.length === 0) throw new MappingError('La tabla 8.1 no trae filas');
  return rows;
}

export function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

export function buildMapping(
  planMarkdown: string,
  courses: readonly Pick<LegacyCourse, 'cid' | 'course'>[],
  planFile = 'docs/PLAN_PREGRADO.md',
): MappingFile {
  const rows = parsePlanTable(planMarkdown);
  const placed = new Set(rows.flatMap((row) => row.blocks.flatMap((block) => block.courses)));
  const byCid = new Map(courses.map((course) => [course.cid, course]));
  const doubtful = new Map<string, string>();
  for (const [cid, reason] of Object.entries(PLAN_DOUBTFUL)) doubtful.set(cid, reason);
  for (const course of courses) {
    if (!placed.has(course.cid) && !doubtful.has(course.cid)) {
      doubtful.set(course.cid, 'Sin ubicar en la tabla 8.1');
    }
  }
  const mapping: MappingFile = {
    version: 1,
    source: { file: planFile, section: '8.1', sha256: sha256(planMarkdown) },
    subjects: rows.map((row) => ({
      slug: slugify(row.subject),
      title: row.subject,
      blocks: row.blocks.map((block) => ({
        slug: slugify(block.title),
        title: block.title,
        courses: block.courses,
      })),
    })),
    doubtful: [...doubtful]
      .filter(([cid]) => byCid.has(cid))
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([cid, reason]) => ({
        cid,
        title: cleanTitle(byCid.get(cid)?.course.title ?? ''),
        reason,
        decision: 'pendiente' as const,
      })),
    openQuestions: [{ ...PRIVATE_QUESTION }],
    privateCourses: 'pendiente',
  };
  validateMapping(mapping, courses);
  return mapping;
}

/** Revisa que el archivo de mapeo cuadre con los cursos leídos. Lanza MappingError si no */
export function validateMapping(
  input: unknown,
  courses: readonly Pick<LegacyCourse, 'cid'>[],
): MappingFile {
  const parsed = MappingFileSchema.safeParse(input);
  if (!parsed.success) {
    throw new MappingError(`El archivo de mapeo no cumple su forma. ${parsed.error.message}`);
  }
  const mapping = parsed.data;
  const known = new Set(courses.map((course) => course.cid));
  const seen = new Map<string, string>();
  const slugs = new Set<string>();
  for (const subject of mapping.subjects) {
    if (slugs.has(subject.slug)) throw new MappingError(`Materia repetida ${subject.slug}`);
    slugs.add(subject.slug);
    const blockSlugs = new Set<string>();
    for (const block of subject.blocks) {
      if (blockSlugs.has(block.slug)) throw new MappingError(`Bloque repetido ${block.slug}`);
      blockSlugs.add(block.slug);
      for (const cid of block.courses) {
        if (!known.has(cid))
          throw new MappingError(`El curso ${cid} del mapeo no existe en los datos`);
        const where = `${subject.slug}/${block.slug}`;
        const before = seen.get(cid);
        if (before) throw new MappingError(`El curso ${cid} está en ${before} y en ${where}`);
        seen.set(cid, where);
      }
    }
  }
  const doubtfulIds = new Set<string>();
  for (const item of mapping.doubtful) {
    if (!known.has(item.cid))
      throw new MappingError(`El dudoso ${item.cid} no existe en los datos`);
    if (doubtfulIds.has(item.cid)) throw new MappingError(`Dudoso repetido ${item.cid}`);
    doubtfulIds.add(item.cid);
  }
  for (const cid of known) {
    if (!seen.has(cid) && !doubtfulIds.has(cid)) {
      throw new MappingError(`El curso ${cid} no está en ningún bloque ni marcado como dudoso`);
    }
  }
  return mapping;
}
