// Catálogo de pregrado (F1 del plan de pregrado, sección 3). Materia, bloque, clase y lo protegido de cada
// clase, con la forma en que llegan las filas de Supabase (nombres de columna tal cual). Es el contrato de
// la migración 20261210000001_course_catalog_access.sql y lo que valida la app al leer el catálogo antes
// de usarlo. Las listas cerradas se comparan con las restricciones de la migración en catalog.test.ts.
//
// Regla de oro. lesson_assets no se lee desde la app del alumno. LessonAssetRowSchema solo sirve para el
// panel del instructor y del admin, y para la carga de contenido (M1)
import { z } from 'zod';

/** Estado de una materia, un bloque o una clase. Escondida sale de la vitrina pero sigue abierta a quien ya tiene acceso */
export const CATALOG_STATUSES = ['draft', 'published', 'hidden'] as const;
export const CatalogStatusSchema = z.enum(CATALOG_STATUSES);
export type CatalogStatus = z.infer<typeof CatalogStatusSchema>;

/** Momento como lo devuelve Postgres por la API, ISO 8601 con zona y hasta microsegundos */
export const DbTimestampSchema = z.iso.datetime({ offset: true });

/** Clave legible de una materia o un bloque, la misma regla que subjects.slug y blocks.slug */
export const CatalogSlugSchema = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

/** Llave de la carga de contenido (M1), para volver a cargar sin duplicar */
export const LegacyKeySchema = z.string().min(1).max(120);

/**
 * Un título tiene de 1 a max caracteres sin contar los espacios de los lados, igual que la base
 * (char_length(btrim(title)) between 1 and max). btrim quita solo espacios y char_length cuenta caracteres
 */
const TitleSchema = (max: number) =>
  z.string().refine((value) => {
    const length = Array.from(value.replace(/^ +| +$/g, '')).length;
    return length >= 1 && length <= max;
  }, `El título lleva de 1 a ${max} caracteres, sin contar los espacios de los lados`);
const DescriptionSchema = z.string().max(4000);
const PositionSchema = z.int().min(0);
const DurationSecondsSchema = z.int().min(0);

export const SubjectRowSchema = z.strictObject({
  id: z.uuid(),
  slug: CatalogSlugSchema,
  title: TitleSchema(120),
  description: DescriptionSchema,
  /** Instructor dueño. null si la maneja el admin */
  instructor_id: z.uuid().nullable(),
  status: CatalogStatusSchema,
  position: PositionSchema,
  legacy_key: LegacyKeySchema.nullable(),
  created_at: DbTimestampSchema,
  updated_at: DbTimestampSchema,
});
export type SubjectRow = z.infer<typeof SubjectRowSchema>;

export const BlockRowSchema = z.strictObject({
  id: z.uuid(),
  subject_id: z.uuid(),
  slug: CatalogSlugSchema,
  title: TitleSchema(120),
  description: DescriptionSchema,
  status: CatalogStatusSchema,
  position: PositionSchema,
  legacy_key: LegacyKeySchema.nullable(),
  created_at: DbTimestampSchema,
  updated_at: DbTimestampSchema,
});
export type BlockRow = z.infer<typeof BlockRowSchema>;

/** Una clase con sus datos de vitrina. Lo que se reproduce o se baja vive en lesson_assets */
export const LessonRowSchema = z.strictObject({
  id: z.uuid(),
  block_id: z.uuid(),
  title: TitleSchema(160),
  description: DescriptionSchema,
  duration_seconds: DurationSecondsSchema.nullable(),
  position: PositionSchema,
  /** Clase de muestra. La abre cualquiera con sesión si toda su cadena está publicada */
  is_free_sample: z.boolean(),
  status: CatalogStatusSchema,
  legacy_key: LegacyKeySchema.nullable(),
  created_at: DbTimestampSchema,
  updated_at: DbTimestampSchema,
});
export type LessonRow = z.infer<typeof LessonRowSchema>;

export const LESSON_ASSET_KINDS = ['video', 'pdf', 'image'] as const;
export const LessonAssetKindSchema = z.enum(LESSON_ASSET_KINDS);
export type LessonAssetKind = z.infer<typeof LessonAssetKindSchema>;

/** Id de un video en Bunny Stream, un GUID en minúsculas */
export const BunnyVideoIdSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
/** Id de un video de YouTube, el respaldo mientras el original no está en Bunny */
export const YoutubeIdSchema = z.string().regex(/^[A-Za-z0-9_-]{11}$/);
/** Ruta dentro del bucket privado, sin .. ni diagonal al inicio */
export const StoragePathSchema = z
  .string()
  .regex(/^[A-Za-z0-9_][A-Za-z0-9/_.-]{0,299}$/)
  .refine((value) => !value.includes('..'), 'La ruta no puede subir de carpeta');

/**
 * Lo protegido de una clase. Solo lo ven el instructor dueño y el admin. Un video lleva al menos una fuente
 * (id de Bunny o de YouTube) y no lleva ruta de Storage. Un PDF o una imagen llevan ruta de Storage y no
 * llevan id de video
 */
export const LessonAssetRowSchema = z
  .strictObject({
    id: z.uuid(),
    lesson_id: z.uuid(),
    kind: LessonAssetKindSchema,
    /** Parte de la clase, 1 y 2 en una clase en dos partes */
    part: z.int().min(1).max(20),
    title: z.string().max(200),
    duration_seconds: DurationSecondsSchema.nullable(),
    bunny_video_id: BunnyVideoIdSchema.nullable(),
    youtube_id: YoutubeIdSchema.nullable(),
    storage_path: StoragePathSchema.nullable(),
    legacy_key: LegacyKeySchema.nullable(),
    created_at: DbTimestampSchema,
    updated_at: DbTimestampSchema,
  })
  .refine(
    (row) =>
      row.kind === 'video'
        ? row.storage_path === null && (row.bunny_video_id !== null || row.youtube_id !== null)
        : row.bunny_video_id === null && row.youtube_id === null && row.storage_path !== null,
    'Un video lleva su fuente y no lleva ruta de Storage, y un PDF o una imagen llevan ruta y no id de video',
  );
export type LessonAssetRow = z.infer<typeof LessonAssetRowSchema>;
