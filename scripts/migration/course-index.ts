// Índice de cursos viejos a lo que se da al comprarlos (8.1 y 8.3 del plan de pregrado).
// Se arma de los dos archivos que deja M1 fuera del repo, el catálogo convertido (catalogo-m1.json) y el
// mapeo de cursos (mapeo-cursos.json), y no lleva datos de alumnos. Reglas
//   - Un curso de una o dos lecciones es una clase (lesson:c<cid>) y da acceso a esa clase.
//   - Un curso de tres lecciones o más es un bloque de clases. Si el bloque del catálogo nuevo es solo de ese
//     curso, da acceso al bloque. Si el bloque lo comparte con otros cursos, da acceso a las clases del
//     curso y no al bloque, porque abrir el bloque regalaría los otros cursos. Queda anotado en el informe
//   - Lo que M1 dejó pendiente (dudosos, privados sin materia, clases sin piezas) no da nada y se reporta aparte
// La llave de cada acceso es la del catálogo de M1 (legacy_key), nunca un identificador de la base
import { createHash } from 'node:crypto';
import {
  CatalogOutputSchema,
  MappingFileSchema,
  type CatalogOutput,
  type MappingFile,
} from '../content/legacy-schema.ts';
import {
  CourseIndexSchema,
  COURSE_INDEX_VERSION,
  ImportError,
  type CourseIndex,
  type GrantRef,
} from './schema.ts';

export function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Título sin acentos, en minúsculas y con espacios simples, para casar el título de una inscripción */
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function buildCourseIndex(
  catalogJson: unknown,
  mappingJson: unknown,
  hashes: { catalogSha256: string; mappingSha256: string },
): CourseIndex {
  const catalog: CatalogOutput = (() => {
    const parsed = CatalogOutputSchema.safeParse(catalogJson);
    if (!parsed.success) throw new ImportError('El catálogo de M1 no cumple su forma');
    return parsed.data;
  })();
  const mapping: MappingFile = (() => {
    const parsed = MappingFileSchema.safeParse(mappingJson);
    if (!parsed.success)
      throw new ImportError('El archivo de mapeo de cursos de M1 no cumple su forma');
    return parsed.data;
  })();

  // Cursos de cada bloque según el mapeo, para saber si un bloque es de un solo curso
  const coursesOfBlock = new Map<string, string[]>();
  for (const subject of mapping.subjects) {
    for (const block of subject.blocks) {
      coursesOfBlock.set(`block:${subject.slug}/${block.slug}`, block.courses);
    }
  }
  const doubtful = new Map(mapping.doubtful.map((item) => [item.cid, item]));

  const mappedLessons = new Map<string, typeof catalog.tables.lessons>();
  for (const lesson of catalog.tables.lessons) {
    const list = mappedLessons.get(lesson.legacy.cid) ?? [];
    list.push(lesson);
    mappedLessons.set(lesson.legacy.cid, list);
  }
  const heldLessons = new Map<string, typeof catalog.held.lessons>();
  for (const lesson of catalog.held.lessons) {
    const list = heldLessons.get(lesson.legacy.cid) ?? [];
    list.push(lesson);
    heldLessons.set(lesson.legacy.cid, list);
  }

  const cids = new Set<string>([
    ...mappedLessons.keys(),
    ...heldLessons.keys(),
    ...doubtful.keys(),
  ]);
  for (const subject of mapping.subjects)
    for (const block of subject.blocks) for (const cid of block.courses) cids.add(cid);

  const courses: CourseIndex['courses'] = [...cids]
    .sort((a, b) => Number(a) - Number(b))
    .map((cid) => {
      const placed = mappedLessons.get(cid) ?? [];
      const held = heldLessons.get(cid) ?? [];
      const title =
        placed[0]?.legacy.courseTitle ??
        held[0]?.legacy.courseTitle ??
        doubtful.get(cid)?.title ??
        '';
      const pending = (reason: string) => ({
        cid,
        title,
        status: 'pending' as const,
        reason,
        grants: [],
        note: null,
      });
      if (placed.length === 0) {
        if (held.length > 0) return pending(doubtful.get(cid)?.reason ?? 'M1 lo dejó sin bloque');
        return pending(doubtful.get(cid)?.reason ?? 'Ninguna clase del curso llegó al catálogo');
      }
      const blockKey = placed[0]?.blockKey ?? null;
      if (blockKey === null) return pending('M1 lo dejó sin bloque');
      const isBlockCourse = placed.some((lesson) => /-l\d+$/.test(lesson.key));
      if (!isBlockCourse) {
        const grants: GrantRef[] = placed.map((lesson) => ({ scope: 'lesson', key: lesson.key }));
        return { cid, title, status: 'mapped' as const, reason: null, grants, note: null };
      }
      const siblings = coursesOfBlock.get(blockKey) ?? [];
      if (siblings.length === 1 && siblings[0] === cid) {
        return {
          cid,
          title,
          status: 'mapped' as const,
          reason: null,
          grants: [{ scope: 'block' as const, key: blockKey }],
          note: null,
        };
      }
      return {
        cid,
        title,
        status: 'mapped' as const,
        reason: null,
        grants: placed.map((lesson) => ({ scope: 'lesson' as const, key: lesson.key })),
        note: 'Bloque compartido con otros cursos, se dio por clases',
      };
    });

  return CourseIndexSchema.parse({
    version: COURSE_INDEX_VERSION,
    source: hashes,
    courses,
  });
}

export function parseCourseIndex(json: unknown): CourseIndex {
  const parsed = CourseIndexSchema.safeParse(json);
  if (!parsed.success) throw new ImportError('El índice de cursos no cumple su forma');
  return parsed.data;
}
