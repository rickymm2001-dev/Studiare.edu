// Tipos de la tubería de contenido de M1 (8 del plan de pregrado). Describen dos cosas.
//   1. La entrada. Los JSON que se sacaron del panel de studiare.mx (admin-cursos, catalogo, instructores
//      y categorias). Son datos no confiables, así que se validan con zod antes de usarlos.
//   2. La salida. El catálogo nuevo en tres niveles (materia, bloque y clase) con sus recursos,
//      cuestionarios y preguntas, con las columnas que nombra la sección 3 del plan.
//
// IMPORTANTE. Este módulo es provisional. El contrato de datos definitivo es el bloque F1, que escribe los
// esquemas zod en src/data/schemas/catalog.ts. Cuando F1 exista, estos tipos de salida se reemplazan por
// los suyos y la carga a la base usa los de F1. Hasta entonces sirven para que la corrida en seco tenga
// forma y para que las pruebas la fijen. No se importa nada de src desde aquí a propósito.
import { z } from 'zod';

// ---------------------------------------------------------------------------------------------------
// Entrada, el panel viejo
// ---------------------------------------------------------------------------------------------------

export const LegacyQuestionSchema = z.looseObject({
  id: z.string().min(1),
  q: z.string(),
  type: z.string(),
  opts: z.array(z.string()),
  correct: z.array(z.number().int()),
});

export const LegacyLessonSchema = z.looseObject({
  k: z.literal('lesson'),
  id: z.string().min(1),
  title: z.string(),
  lesson_type: z.string().optional(),
  lesson_provider: z.string().optional(),
  video_url: z.string().optional(),
  duration: z.string().optional(),
  summary: z.string().optional(),
  free_lesson: z.string().optional(),
});

export const LegacyQuizSchema = z.looseObject({
  k: z.literal('quiz'),
  id: z.string().min(1),
  title: z.string(),
  quiz_duration: z.string().optional(),
  total_marks: z.string().optional(),
  number_of_quiz_retakes: z.string().optional(),
  summary: z.string().optional(),
  questions: z.array(LegacyQuestionSchema),
});

export const LegacyItemSchema = z.discriminatedUnion('k', [LegacyLessonSchema, LegacyQuizSchema]);

export const LegacySectionSchema = z.looseObject({
  id: z.string().min(1),
  title: z.string(),
  items: z.array(LegacyItemSchema),
});

export const LegacyCourseSchema = z.looseObject({
  cid: z.string().regex(/^\d+$/),
  course: z.looseObject({
    title: z.string(),
    status: z.string(),
    short_description: z.string().optional(),
    description: z.string().optional(),
  }),
  category: z.string().optional(),
  secs: z.array(LegacySectionSchema),
});

/** El archivo trae los cursos como lista. Cada uno se valida por separado para poder rechazar solo el malo */
export const LegacyAdminFileSchema = z.looseObject({ cursos: z.array(z.unknown()) });

export const LegacyCatalogCourseSchema = z.looseObject({
  id: z.number().int(),
  titulo: z.string(),
  categoria: z.string().nullable().optional(),
  instructores: z.array(z.looseObject({ id: z.number().int(), nombre: z.string() })).default([]),
  en_listado: z.boolean().optional(),
  temario: z
    .array(
      z.looseObject({
        lecciones: z.array(
          z.looseObject({ id: z.number().int(), vista_previa_gratuita: z.boolean().optional() }),
        ),
      }),
    )
    .default([]),
});
export const LegacyCatalogSchema = z.array(z.unknown());

export const LegacyInstructorSchema = z.looseObject({
  id: z.number().int(),
  nombre: z.string(),
  biografia_corta: z.string().nullable().optional(),
  biografia: z.string().nullable().optional(),
  foto_url: z.string().nullable().optional(),
});
export const LegacyInstructorsSchema = z.array(LegacyInstructorSchema);

export const LegacyCategorySchema = z.looseObject({ slug: z.string(), nombre: z.string() });
export const LegacyCategoriesSchema = z.array(LegacyCategorySchema);

export type LegacyQuestion = z.infer<typeof LegacyQuestionSchema>;
export type LegacyLesson = z.infer<typeof LegacyLessonSchema>;
export type LegacyQuiz = z.infer<typeof LegacyQuizSchema>;
export type LegacyCourse = z.infer<typeof LegacyCourseSchema>;
export type LegacyCatalogCourse = z.infer<typeof LegacyCatalogCourseSchema>;
export type LegacyInstructor = z.infer<typeof LegacyInstructorSchema>;

// ---------------------------------------------------------------------------------------------------
// Mapeo de cursos, el archivo que edita Paco
// ---------------------------------------------------------------------------------------------------

export const SlugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const MappingFileSchema = z.strictObject({
  version: z.literal(1),
  /** De dónde salió, para saber si el plan cambió desde que se generó */
  source: z.strictObject({
    file: z.string(),
    section: z.string(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  subjects: z.array(
    z.strictObject({
      slug: SlugSchema,
      title: z.string().min(1),
      blocks: z.array(
        z.strictObject({
          slug: SlugSchema,
          title: z.string().min(1),
          /** Ids de curso del panel viejo, en el orden en que se muestran las clases */
          courses: z.array(z.string().regex(/^\d+$/)),
        }),
      ),
    }),
  ),
  /** Cursos que decide Paco. Un curso que está aquí y no está en ningún bloque queda pendiente */
  doubtful: z.array(
    z.strictObject({
      cid: z.string().regex(/^\d+$/),
      title: z.string(),
      reason: z.string().min(1),
      decision: z.enum(['pendiente', 'incluir', 'excluir']),
    }),
  ),
  /** Preguntas abiertas que no son de un curso solo. Cuentan como dudosos en el informe */
  openQuestions: z.array(
    z.strictObject({
      id: z.string().min(1),
      question: z.string().min(1),
      answer: z.string().nullable(),
    }),
  ),
  /** Qué hacer con los cursos privados del panel viejo. Mientras sea pendiente quedan escondidos */
  privateCourses: z.enum(['pendiente', 'publicar', 'esconder']),
});
export type MappingFile = z.infer<typeof MappingFileSchema>;

// ---------------------------------------------------------------------------------------------------
// Salida, el catálogo nuevo (sección 3 del plan)
// ---------------------------------------------------------------------------------------------------

/** Todo entra como borrador o escondido. Nada se publica solo, lo publica Paco al revisar */
export const ContentStateSchema = z.enum(['draft', 'hidden']);
export type ContentState = z.infer<typeof ContentStateSchema>;

export const SubjectRowSchema = z.strictObject({
  key: z.string(),
  title: z.string(),
  order: z.number().int().positive(),
  state: ContentStateSchema,
  ownerLegacyInstructorId: z.number().int().nullable(),
});

export const BlockRowSchema = z.strictObject({
  key: z.string(),
  subjectKey: z.string(),
  title: z.string(),
  order: z.number().int().positive(),
  state: ContentStateSchema,
});

export const LessonRowSchema = z.strictObject({
  key: z.string(),
  /** Nulo solo en los pendientes, que no tienen bloque todavía */
  blockKey: z.string().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  order: z.number().int().positive(),
  durationSeconds: z.number().int().nonnegative().nullable(),
  /** Muestra gratis. Solo se marca si la clase entera es de una pieza, ver el informe */
  isFreeSample: z.boolean(),
  state: ContentStateSchema,
  legacy: z.strictObject({
    cid: z.string(),
    lessonIds: z.array(z.string()),
    section: z.string().nullable(),
    courseTitle: z.string(),
  }),
});

export const AssetKindSchema = z.enum(['video', 'pdf', 'image']);

export const LessonAssetRowSchema = z.strictObject({
  key: z.string(),
  lessonKey: z.string(),
  kind: AssetKindSchema,
  /** Parte de la clase, 1 y 2 en una clase en dos partes */
  part: z.number().int().positive(),
  title: z.string(),
  durationSeconds: z.number().int().nonnegative().nullable(),
  /** El panel viejo marcó esta pieza como vista previa gratuita */
  legacyFreePreview: z.boolean(),
  /** Origen. YouTube es solo el respaldo hasta que cada original esté en Bunny */
  youtubeId: z.string().nullable(),
  /** Se llena en la subida a Bunny, que no es parte de esta corrida */
  bunnyVideoId: z.null(),
  /** Se llena al subir el archivo a Storage privado */
  storagePath: z.null(),
  /** El panel viejo no guardó el archivo de este PDF o imagen, lo tiene que dar Paco */
  sourceMissing: z.boolean(),
  legacyLessonId: z.string(),
});

export const QuizRowSchema = z.strictObject({
  key: z.string(),
  scope: z.enum(['lesson', 'block']),
  lessonKey: z.string().nullable(),
  blockKey: z.string().nullable(),
  title: z.string(),
  instructions: z.string().nullable(),
  timeLimitSeconds: z.number().int().positive().nullable(),
  /** Valor tal cual del panel viejo. No se sabe si cero significa sin límite, lo decide C3 */
  legacyRetakes: z.number().int().nullable(),
  legacyTotalMarks: z.number().int().nullable(),
  order: z.number().int().positive(),
  state: ContentStateSchema,
  /** En un cuestionario de bloque, las clases de la sección de donde salió */
  coversLessonKeys: z.array(z.string()),
  legacy: z.strictObject({ cid: z.string(), quizId: z.string() }),
});

export const QuestionKindSchema = z.enum(['single', 'multiple', 'true_false', 'fill_blank']);
export type QuestionKind = z.infer<typeof QuestionKindSchema>;

export const QuestionIssueSchema = z.enum([
  'sin_respuesta',
  'vacia',
  'correcta_fuera_de_rango',
  'una_correcta_invalida',
  'varias_con_menos_de_dos',
  'opcion_vacia',
  'opciones_repetidas',
  'tipo_desconocido',
]);
export type QuestionIssue = z.infer<typeof QuestionIssueSchema>;

export const QuizQuestionRowSchema = z.strictObject({
  key: z.string(),
  quizKey: z.string(),
  order: z.number().int().positive(),
  kind: QuestionKindSchema,
  prompt: z.string(),
  options: z.array(z.string()),
  /** Posiciones desde cero de las opciones correctas. En el panel viejo eran números desde uno */
  correct: z.array(z.number().int().nonnegative()),
  /** Respuestas aceptadas de una pregunta de completar. El panel viejo no guardó ninguna */
  acceptedAnswers: z.array(z.string()),
  explanation: z.null(),
  /** Etiquetas de sesgo. Vacío, las propone la IA después y el instructor las corrige */
  biasTags: z.array(z.never()),
  issues: z.array(QuestionIssueSchema),
  legacyId: z.string(),
});

export const InstructorRowSchema = z.strictObject({
  legacyId: z.number().int(),
  name: z.string(),
  bioShort: z.string().nullable(),
  bio: z.string().nullable(),
});

export const TablesSchema = z.strictObject({
  subjects: z.array(SubjectRowSchema),
  blocks: z.array(BlockRowSchema),
  lessons: z.array(LessonRowSchema),
  lesson_assets: z.array(LessonAssetRowSchema),
  quizzes: z.array(QuizRowSchema),
  quiz_questions: z.array(QuizQuestionRowSchema),
});

export const CatalogOutputSchema = z.strictObject({
  schemaVersion: z.literal(1),
  /** Aviso para quien lea el archivo. Los tipos definitivos son los de F1 */
  note: z.string(),
  instructors: z.array(InstructorRowSchema),
  tables: TablesSchema,
  /** Lo que no tiene bloque todavía. Se vuelve catálogo cuando Paco decide y se corre otra vez */
  held: TablesSchema,
});

export type SubjectRow = z.infer<typeof SubjectRowSchema>;
export type BlockRow = z.infer<typeof BlockRowSchema>;
export type LessonRow = z.infer<typeof LessonRowSchema>;
export type LessonAssetRow = z.infer<typeof LessonAssetRowSchema>;
export type QuizRow = z.infer<typeof QuizRowSchema>;
export type QuizQuestionRow = z.infer<typeof QuizQuestionRowSchema>;
export type InstructorRow = z.infer<typeof InstructorRowSchema>;
export type Tables = z.infer<typeof TablesSchema>;
export type CatalogOutput = z.infer<typeof CatalogOutputSchema>;

export function emptyTables(): Tables {
  return {
    subjects: [],
    blocks: [],
    lessons: [],
    lesson_assets: [],
    quizzes: [],
    quiz_questions: [],
  };
}
