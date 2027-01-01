// Filas del panel de instructor (D1). Forma en que llegan de las funciones de la migración
// 20261224000001_instructor_panel.sql. Los montos llegan como número o como texto, según el tipo de Postgres. Ningún
// precio vive en el código. Aquí solo se valida la forma
import { z } from 'zod';
import { DaySchema, StudentDateKindSchema } from '@/data/schemas/studentDates';

const Count = z.coerce.number().int().nonnegative();
const Stamp = z.string().min(10);

// pending es lo que espera la aprobación del administrador (20270110000001_course_approval.sql). Solo lo llevan cursos,
// unidades y clases. Un cuestionario se publica sin revisión
export const STATUSES = ['draft', 'pending', 'published', 'hidden'] as const;
export const StatusSchema = z.enum(STATUSES);
export type ContentStatus = z.infer<typeof StatusSchema>;
export const QuizStatusSchema = StatusSchema.exclude(['pending']);
export type QuizStatus = z.infer<typeof QuizStatusSchema>;

export const QUESTION_KINDS = ['single', 'multiple', 'true_false', 'fill_blank'] as const;
export const QuestionKindSchema = z.enum(QUESTION_KINDS);
export type QuestionKind = z.infer<typeof QuestionKindSchema>;

export const SubjectRowSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  status: StatusSchema,
  position: Count,
  block_count: Count,
  lesson_count: Count,
});

export const TreeLessonSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: StatusSchema,
  position: Count,
  duration_seconds: z.number().int().nonnegative().nullable(),
  asset_count: Count,
  quiz_count: Count,
  // Migración 20270215000003. Un servidor que todavía no los manda deja la pantalla como estaba, sin decir que falta un
  // video que nadie revisó. Por eso van sin valor por omisión
  has_video: z.boolean().optional(),
  video_pending: z.boolean().optional(),
  file_count: Count.optional(),
});

export const TreeBlockSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string(),
  status: StatusSchema,
  position: Count,
  lessons: z.array(TreeLessonSchema),
});

export const SubjectTreeSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string(),
  status: StatusSchema,
  blocks: z.array(TreeBlockSchema),
});

export const AssetSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['video', 'pdf', 'image']),
  part: Count,
  title: z.string(),
  duration_seconds: z.number().int().nonnegative().nullable(),
  source: z.enum(['bunny', 'youtube', 'storage']),
});

export const LessonDetailSchema = z.object({
  id: z.uuid(),
  block_id: z.uuid(),
  subject_id: z.uuid(),
  title: z.string(),
  description: z.string(),
  duration_seconds: z.number().int().nonnegative().nullable(),
  status: StatusSchema,
  is_free_sample: z.boolean(),
  assets: z.array(AssetSchema),
});

export const QuizRowSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: QuizStatusSchema,
  time_limit_seconds: z.number().int().nullable(),
  question_count: Count,
  position: Count,
});

export const OptionSchema = z.object({ id: z.string(), text: z.string() });
export const BiasTagSchema = z.object({ tag: z.string(), ai_generated: z.boolean() });

export const QuestionSchema = z.object({
  id: z.uuid(),
  position: Count,
  kind: QuestionKindSchema,
  prompt: z.string(),
  options: z.array(OptionSchema),
  correct: z.array(z.string()).nullable(),
  explanation: z.string(),
  bias_tags: z.array(BiasTagSchema),
});

export const QuizDetailSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: QuizStatusSchema,
  time_limit_seconds: z.number().int().nullable(),
  question_count: Count,
  scope: z.enum(['lesson', 'block', 'subject']),
  has_attempts: z.boolean(),
  questions: z.array(QuestionSchema),
});

export const StudentRowSchema = z.object({
  alias: z.string(),
  subject_id: z.uuid(),
  subject_title: z.string(),
  access_until: Stamp,
  lessons_done: Count,
  lessons_total: Count,
});

/** Las fechas que anotaron los alumnos (20270205000001_student_dates.sql). Solo el nombre, nunca un id de cuenta */
export const StudentDateRowSchema = z.object({
  student_name: z.string(),
  subject_id: z.uuid(),
  subject_title: z.string(),
  kind: StudentDateKindSchema,
  day: DaySchema,
  note: z.string(),
});

export const SaleRowSchema = z.object({
  paid_at: Stamp,
  kind: z.string(),
  title: z.string().nullable(),
  subject_title: z.string(),
  amount_mxn: z.coerce.number(),
});

export const MonthRowSchema = z.object({
  month: z.string().min(7),
  orders: Count,
  total_mxn: z.coerce.number(),
});

// Lo que le toca al instructor por mes (20270206000001_royalty_taxes.sql). Los montos los calcula la base con
// el libro de comisiones y los términos de la regalía. Aquí no vive ningún porcentaje
export const EarningsRowSchema = z.object({
  month: z.string().min(7),
  orders: Count,
  gross_mxn: z.coerce.number(),
  iva_mxn: z.coerce.number(),
  net_of_iva_mxn: z.coerce.number(),
  refunded_mxn: z.coerce.number(),
  commission_mxn: z.coerce.number(),
  royalty_base_mxn: z.coerce.number(),
  royalty_mxn: z.coerce.number(),
  balance_mxn: z.coerce.number(),
  // null no pasa por coerce, que lo volvería 0 y escondería que falta la tasa
  iva_pct: z.union([z.null(), z.coerce.number()]),
  iva_since: z.string().nullable(),
  // Casi siempre uno. Dos si la regalía cambió a mitad del mes, y ninguno si no había regalía definida
  royalty_pcts: z.array(z.coerce.number()),
});

/** El porcentaje total de regalía vigente. null si no hay ninguno definido, y no pasa por coerce, que lo volvería 0 */
export const RoyaltyNowSchema = z.union([z.null(), z.coerce.number()]);

// Lo que se le pagó al instructor (20270210000001_instructor_payouts.sql). Solo lo suyo, de los meses que el admin ya
// cerró. No trae la ruta del comprobante ni el motivo de una anulación, que son del equipo
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const MyPayoutsSchema = z.object({
  closed_through: Day.nullable(),
  owed_mxn: z.coerce.number(),
  paid_mxn: z.coerce.number(),
  pending_mxn: z.coerce.number(),
  months: z.array(
    z.object({
      month: Day,
      owed_mxn: z.coerce.number(),
      adjustments_mxn: z.coerce.number(),
      paid_mxn: z.coerce.number(),
    }),
  ),
  payouts: z.array(
    z.object({
      month: Day,
      amount_mxn: z.coerce.number(),
      paid_on: Day,
      reference: z.string(),
      voids: z.boolean(),
    }),
  ),
});

// Resultados por cuestionario. Solo agregados. No llega el id ni el alias de ningún alumno, ni la respuesta correcta
export const QuizResultRowSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: QuizStatusSchema,
  scope: z.enum(['lesson', 'block', 'subject']),
  question_count: Count,
  subject_id: z.uuid(),
  subject_title: z.string(),
  block_title: z.string().nullable(),
  lesson_title: z.string().nullable(),
  attempts: Count,
  students: Count,
  late_attempts: Count,
  calibrating: z.boolean(),
  average: z.coerce.number().min(0).max(100).nullable(),
});

export const QuizResultsSchema = z.object({
  min_attempts: Count,
  quizzes: z.array(QuizResultRowSchema),
});

export const QuestionResultSchema = z.object({
  id: z.uuid(),
  position: Count,
  kind: QuestionKindSchema,
  prompt: z.string(),
  open: z.boolean(),
  graded_count: Count,
  correct_count: Count,
  unanswered_count: Count,
  correct_pct: z.coerce.number().min(0).max(100).nullable(),
});

export const QuizResultDetailSchema = z.object({
  min_attempts: Count,
  attempts: Count,
  calibrating: z.boolean(),
  questions: z.array(QuestionResultSchema),
});

export const ProfileSchema = z.object({ booking_url: z.string().nullable() });
export const UploadReplySchema = z.object({
  assetId: z.string().nullable().optional(),
  kind: z.string(),
});
