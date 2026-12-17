// Filas del panel de administrador de cursos (D2). Forma en que llegan de las funciones de la migración
// 20261219000001_course_admin.sql. Los montos llegan como número o como texto, según el tipo de Postgres.
// Ningún precio vive en el código. Aquí solo se valida la forma
import { z } from 'zod';

const Money = z.coerce.number();
const Count = z.coerce.number().int().nonnegative();
const Stamp = z.string().min(10);

// Los alcances que el panel da a mano. El alcance ai solo lo da un plan, y admin_give_course_access no lo acepta, así que
// no está aquí. Sí se muestra en la lista de accesos del alumno (SHOWN_ACCESS_SCOPES)
export const ACCESS_SCOPES = ['lesson', 'block', 'subject', 'tools', 'all_courses'] as const;
export const AccessScopeSchema = z.enum(ACCESS_SCOPES);
export type AccessScope = z.infer<typeof AccessScopeSchema>;
export const SHOWN_ACCESS_SCOPES = [...ACCESS_SCOPES, 'ai'] as const;
export const ShownAccessScopeSchema = z.enum(SHOWN_ACCESS_SCOPES);
export type ShownAccessScope = z.infer<typeof ShownAccessScopeSchema>;

export const ACCESS_STATES = ['active', 'upcoming', 'expired', 'revoked'] as const;
export const AccessStateSchema = z.enum(ACCESS_STATES);
export type AccessState = z.infer<typeof AccessStateSchema>;

export const ORDER_STATUSES = [
  'pending',
  'paid',
  'expired',
  'failed',
  'canceled',
  'refunded',
  'disputed',
] as const;
export const OrderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const StudentRowSchema = z.object({
  user_id: z.uuid(),
  alias: z.string().nullable(),
  email: z.string().nullable(),
  role: z.string(),
  created_at: Stamp,
});

export const AccessRowSchema = z.object({
  id: z.uuid(),
  scope: ShownAccessScopeSchema,
  title: z.string().nullable(),
  source: z.enum(['purchase', 'subscription', 'manual', 'migration']),
  state: AccessStateSchema,
  starts_at: Stamp,
  ends_at: Stamp,
  created_at: Stamp,
  note: z.string().nullable(),
  revoked_at: Stamp.nullable(),
  revoke_reason: z.string().nullable(),
});

export const OrderRowSchema = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  alias: z.string().nullable(),
  email: z.string().nullable(),
  kind: z.string(),
  title: z.string().nullable(),
  list_price_mxn: Money,
  credits_applied_mxn: Money,
  charged_mxn: Money,
  method: z.string().nullable(),
  status: OrderStatusSchema,
  created_at: Stamp,
  paid_at: Stamp.nullable(),
  // admin_list_orders y admin_order todavía no lo mandan. Cuando lo manden se lee sin cambiar nada más aquí
  expires_at: Stamp.nullable().optional(),
  incident_count: Count,
  total: Count,
});

export const IncidentRowSchema = z.object({
  id: z.coerce.number().int(),
  order_id: z.uuid(),
  kind: z.string(),
  detail: z.record(z.string(), z.unknown()),
  created_at: Stamp,
  order_status: z.string().nullable(),
  alias: z.string().nullable(),
  total: Count,
});

export const ProductRowSchema = z.object({
  product_id: z.uuid(),
  kind: z.enum(['lesson', 'block', 'subject', 'plan']),
  plan: z.string().nullable(),
  target_id: z.uuid().nullable(),
  title: z.string().nullable(),
  context_title: z.string().nullable(),
  access_months: z.coerce.number().int().nullable(),
  visible: z.boolean(),
  price_id: z.uuid().nullable(),
  amount_mxn: Money.nullable(),
  billing: z.enum(['one_time', 'month', 'year']).nullable(),
  valid_from: Stamp.nullable(),
  stripe_price_id: z.string().nullable(),
  created_at: Stamp,
});

export const PriceHistoryRowSchema = z.object({
  id: z.uuid(),
  amount_mxn: Money,
  billing: z.enum(['one_time', 'month', 'year']),
  stripe_price_id: z.string().nullable(),
  valid_from: Stamp,
  created_by: z.uuid().nullable(),
  is_current: z.boolean(),
});

export const InstructorRowSchema = z.object({
  user_id: z.uuid(),
  alias: z.string().nullable(),
  email: z.string().nullable(),
  subject_count: Count,
});

export const SubjectRowSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: z.enum(['draft', 'pending', 'published', 'hidden']),
  instructor_id: z.uuid().nullable(),
  instructor_alias: z.string().nullable(),
});

export const AlertRowSchema = z.object({
  id: z.coerce.number().int(),
  kind: z.string(),
  user_id: z.uuid().nullable(),
  alias: z.string().nullable(),
  email: z.string().nullable(),
  detail: z.record(z.string(), z.unknown()),
  created_at: Stamp,
  resolved_at: Stamp.nullable(),
  total: Count,
});

/** Reseña de admin_list_reviews (G3). Solo el alias del autor, nunca el correo */
export const ReviewRowSchema = z.object({
  id: z.uuid(),
  subject_id: z.uuid(),
  subject_title: z.string(),
  rating: z.coerce.number().int().min(1).max(5),
  body: z.string(),
  author_alias: z.string().nullable(),
  created_at: Stamp,
  updated_at: Stamp,
  hidden_at: Stamp.nullable(),
  hidden_reason: z.string().nullable(),
  total: Count,
});

/** Una opción de bloque o clase para elegir un destino. Se lee con las columnas de vitrina, nunca con select * */
export const CatalogOptionSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: z.enum(['draft', 'pending', 'published', 'hidden']),
  // Solo lo traen las clases
  is_free_sample: z.boolean().optional(),
});
