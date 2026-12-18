// Capa de datos del panel de administrador de cursos (D2). Cada llamada es una función de la base que pide
// sesión, rol admin o dueño y dispositivo activo por dentro (migración 20261219000001_course_admin.sql). Aquí
// solo se llaman, se validan con zod y se traducen sus errores. Nada lanza. Los datos de alumnos solo llegan
// al admin y no se guardan ni se mandan a ninguna parte. El correo buscado viaja en el cuerpo de la
// petición, nunca en la dirección
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  AccessRowSchema,
  AlertRowSchema,
  CatalogOptionSchema,
  IncidentRowSchema,
  InstructorRowSchema,
  OrderRowSchema,
  PriceHistoryRowSchema,
  ProductRowSchema,
  ReviewRowSchema,
  StudentRowSchema,
  SubjectRowSchema,
  type AccessScope,
  type ShownAccessScope,
  type AccessState,
  type OrderStatus,
} from './schemas';

export type CourseAdminCloud = Pick<SupabaseClient, 'rpc' | 'from'>;

export type CourseAdminFailure = 'not_admin' | 'no_session' | 'network' | 'invalid' | 'unknown';
export type CourseAdminResult<T> =
  { ok: true; value: T } | { ok: false; reason: CourseAdminFailure; message?: string };

/** Filas por página de las listas largas. Las funciones de la base topan en 100 */
export const COURSE_ADMIN_PAGE_SIZE = 25;

interface RpcError {
  code?: string | undefined;
  message?: string | undefined;
}

function failureOf(error: RpcError): CourseAdminResult<never> {
  if (error.code === '42501') return { ok: false, reason: 'not_admin' };
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  // 22023 lo lanzan las funciones con un texto en español que sirve para decirle qué corregir
  if (error.code === '22023') {
    return error.message
      ? { ok: false, reason: 'invalid', message: error.message }
      : { ok: false, reason: 'invalid' };
  }
  // Sin código es que la petición ni llegó al servidor
  if (!error.code) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'unknown' };
}

async function call<T>(
  cloud: CourseAdminCloud,
  fn: string,
  args: Record<string, unknown> | undefined,
  read: (data: unknown) => T | null,
): Promise<CourseAdminResult<T>> {
  try {
    const reply = await cloud.rpc(fn, args);
    if (reply.error) return failureOf(reply.error);
    const value = read(reply.data);
    return value === null ? { ok: false, reason: 'unknown' } : { ok: true, value };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

function listOf<S extends z.ZodType>(schema: S) {
  return (data: unknown): z.infer<S>[] | null => {
    const parsed = z.array(schema).safeParse(data ?? []);
    return parsed.success ? parsed.data : null;
  };
}

const done = (): true => true;

// ---------------------------------------------------------------------------------------------------
// Modelos para las pantallas
// ---------------------------------------------------------------------------------------------------

export interface StudentHit {
  userId: string;
  alias: string | null;
  email: string | null;
  role: string;
  createdAt: string;
}

export interface AdminAccess {
  id: string;
  scope: ShownAccessScope;
  title: string | null;
  source: 'purchase' | 'subscription' | 'manual' | 'migration';
  state: AccessState;
  startsAt: string;
  endsAt: string;
  createdAt: string;
  note: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
}

export interface Page<T> {
  rows: T[];
  total: number;
}

export interface AdminOrder {
  id: string;
  userId: string;
  alias: string | null;
  email: string | null;
  kind: string;
  title: string | null;
  listPriceMxn: number;
  creditsAppliedMxn: number;
  chargedMxn: number;
  method: string | null;
  status: OrderStatus;
  createdAt: string;
  paidAt: string | null;
  /**
   * Hasta cuándo se puede pagar. undefined si la función del servidor no lo manda, y entonces no se sabe si una
   * pendiente de Mercado Pago tiene ficha
   */
  expiresAt?: string | null;
  incidentCount: number;
}

export interface OrderIncident {
  id: number;
  orderId: string;
  kind: string;
  detail: Record<string, unknown>;
  createdAt: string;
  orderStatus: string | null;
  alias: string | null;
}

export type PriceBilling = 'one_time' | 'month' | 'year';

export interface CurrentPrice {
  id: string;
  amountMxn: number;
  billing: PriceBilling;
  validFrom: string;
  stripePriceId: string | null;
}

export interface AdminProduct {
  productId: string;
  kind: 'lesson' | 'block' | 'subject' | 'plan';
  plan: string | null;
  targetId: string | null;
  title: string | null;
  contextTitle: string | null;
  accessMonths: number | null;
  visible: boolean;
  createdAt: string;
  /** Precio vigente de cada tipo de cobro. Vacío si el producto todavía no tiene precio */
  prices: CurrentPrice[];
}

export interface PriceHistoryEntry extends CurrentPrice {
  createdBy: string | null;
  isCurrent: boolean;
}

export interface AdminInstructor {
  userId: string;
  alias: string | null;
  email: string | null;
  subjectCount: number;
}

export interface AdminSubject {
  id: string;
  title: string;
  status: 'draft' | 'pending' | 'published' | 'hidden';
  instructorId: string | null;
  instructorAlias: string | null;
}

export interface AdminAlert {
  id: number;
  kind: string;
  userId: string | null;
  alias: string | null;
  email: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
  resolvedAt: string | null;
}

export interface CatalogOption {
  id: string;
  title: string;
  status: 'draft' | 'pending' | 'published' | 'hidden';
  /** Solo en las clases. La de muestra se ve sin pagar */
  isFreeSample?: boolean;
}

export interface GiveAccessInput {
  userId: string;
  scope: AccessScope;
  /** Clase, bloque o materia. null en herramientas y todos los cursos */
  targetId: string | null;
  endsAt: string;
  note: string;
}

export interface SetPriceInput {
  productId: string;
  amountMxn: number;
  billing: PriceBilling;
  stripePriceId: string | null;
}

// ---------------------------------------------------------------------------------------------------
// Llamadas
// ---------------------------------------------------------------------------------------------------

export function findStudent(cloud: CourseAdminCloud, email: string) {
  return call(cloud, 'admin_find_student', { p_email: email }, (data) => {
    const rows = listOf(StudentRowSchema)(data);
    return rows
      ? rows.map((row): StudentHit => ({
          userId: row.user_id,
          alias: row.alias,
          email: row.email,
          role: row.role,
          createdAt: row.created_at,
        }))
      : null;
  });
}

export function listUserAccess(cloud: CourseAdminCloud, userId: string) {
  return call(cloud, 'admin_user_access', { p_user: userId }, (data) => {
    const rows = listOf(AccessRowSchema)(data);
    return rows
      ? rows.map((row): AdminAccess => ({
          id: row.id,
          scope: row.scope,
          title: row.title,
          source: row.source,
          state: row.state,
          startsAt: row.starts_at,
          endsAt: row.ends_at,
          createdAt: row.created_at,
          note: row.note,
          revokedAt: row.revoked_at,
          revokeReason: row.revoke_reason,
        }))
      : null;
  });
}

export function giveAccess(cloud: CourseAdminCloud, input: GiveAccessInput) {
  return call(
    cloud,
    'admin_give_course_access',
    {
      p_user: input.userId,
      p_scope: input.scope,
      p_target: input.targetId,
      p_ends_at: input.endsAt,
      p_note: input.note.trim() === '' ? null : input.note.trim(),
    },
    (data) => (typeof data === 'string' ? data : null),
  );
}

/** Por qué no se encoló el correo de un acceso dado a mano (admin_notify_course_access, 20270122000004) */
export type AccessNoticeRefusal =
  'not_found' | 'not_manual' | 'not_active' | 'not_supported' | 'delivery_off' | 'already_sent';

export type AccessNotice = { sent: true } | { sent: false; reason: AccessNoticeRefusal };

const AccessNoticeSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({
    ok: z.literal(false),
    reason: z.enum([
      'not_found',
      'not_manual',
      'not_active',
      'not_supported',
      'delivery_off',
      'already_sent',
    ]),
  }),
]);

/**
 * Le avisa por correo al alumno de un acceso que se le acaba de dar a mano. Manda un correo a una persona, así que la
 * pantalla lo llama solo si el admin marcó la casilla y confirmó. La base lo encola una sola vez por acceso
 */
export function notifyAccess(cloud: CourseAdminCloud, grantId: string) {
  return call(
    cloud,
    'admin_notify_course_access',
    { p_grant: grantId },
    (data): AccessNotice | null => {
      const parsed = AccessNoticeSchema.safeParse(data);
      if (!parsed.success) return null;
      return parsed.data.ok ? { sent: true } : { sent: false, reason: parsed.data.reason };
    },
  );
}

export function revokeAccess(cloud: CourseAdminCloud, grantId: string, reason: string) {
  return call(
    cloud,
    'admin_revoke_course_access',
    { p_grant: grantId, p_reason: reason.trim() },
    (data) => (typeof data === 'boolean' ? data : null),
  );
}

export function listOrders(
  cloud: CourseAdminCloud,
  options: { status: OrderStatus | null; page: number },
) {
  return call(
    cloud,
    'admin_list_orders',
    {
      p_status: options.status,
      p_limit: COURSE_ADMIN_PAGE_SIZE,
      p_offset: options.page * COURSE_ADMIN_PAGE_SIZE,
    },
    (data): Page<AdminOrder> | null => {
      const rows = listOf(OrderRowSchema)(data);
      if (!rows) return null;
      return {
        total: rows[0]?.total ?? 0,
        rows: rows.map((row) => ({
          id: row.id,
          userId: row.user_id,
          alias: row.alias,
          email: row.email,
          kind: row.kind,
          title: row.title,
          listPriceMxn: row.list_price_mxn,
          creditsAppliedMxn: row.credits_applied_mxn,
          chargedMxn: row.charged_mxn,
          method: row.method,
          status: row.status,
          createdAt: row.created_at,
          paidAt: row.paid_at,
          ...(row.expires_at === undefined ? {} : { expiresAt: row.expires_at }),
          incidentCount: row.incident_count,
        })),
      };
    },
  );
}

export function listIncidents(cloud: CourseAdminCloud, page: number) {
  return call(
    cloud,
    'admin_list_order_incidents',
    { p_limit: COURSE_ADMIN_PAGE_SIZE, p_offset: page * COURSE_ADMIN_PAGE_SIZE },
    (data): Page<OrderIncident> | null => {
      const rows = listOf(IncidentRowSchema)(data);
      if (!rows) return null;
      return {
        total: rows[0]?.total ?? 0,
        rows: rows.map((row) => ({
          id: row.id,
          orderId: row.order_id,
          kind: row.kind,
          detail: row.detail,
          createdAt: row.created_at,
          orderStatus: row.order_status,
          alias: row.alias,
        })),
      };
    },
  );
}

export function listProducts(cloud: CourseAdminCloud) {
  return call(cloud, 'admin_list_products', undefined, (data) => {
    const rows = listOf(ProductRowSchema)(data);
    if (!rows) return null;
    // La función da un renglón por producto y tipo de cobro vigente. Aquí se juntan por producto
    const byProduct = new Map<string, AdminProduct>();
    for (const row of rows) {
      let product = byProduct.get(row.product_id);
      if (!product) {
        product = {
          productId: row.product_id,
          kind: row.kind,
          plan: row.plan,
          targetId: row.target_id,
          title: row.title,
          contextTitle: row.context_title,
          accessMonths: row.access_months,
          visible: row.visible,
          createdAt: row.created_at,
          prices: [],
        };
        byProduct.set(row.product_id, product);
      }
      if (row.price_id && row.amount_mxn !== null && row.billing && row.valid_from) {
        product.prices.push({
          id: row.price_id,
          amountMxn: row.amount_mxn,
          billing: row.billing,
          validFrom: row.valid_from,
          stripePriceId: row.stripe_price_id,
        });
      }
    }
    return [...byProduct.values()];
  });
}

export function listPriceHistory(cloud: CourseAdminCloud, productId: string) {
  return call(cloud, 'admin_price_history', { p_product: productId }, (data) => {
    const rows = listOf(PriceHistoryRowSchema)(data);
    return rows
      ? rows.map((row): PriceHistoryEntry => ({
          id: row.id,
          amountMxn: row.amount_mxn,
          billing: row.billing,
          stripePriceId: row.stripe_price_id,
          validFrom: row.valid_from,
          createdBy: row.created_by,
          isCurrent: row.is_current,
        }))
      : null;
  });
}

export function createProduct(
  cloud: CourseAdminCloud,
  input: { kind: 'lesson' | 'block' | 'subject'; targetId: string; accessMonths: number },
) {
  return call(
    cloud,
    'admin_create_product',
    { p_kind: input.kind, p_target: input.targetId, p_access_months: input.accessMonths },
    (data) => (typeof data === 'string' ? data : null),
  );
}

export function updateProduct(
  cloud: CourseAdminCloud,
  input: { productId: string; accessMonths: number | null; visible: boolean },
) {
  return call(
    cloud,
    'admin_update_product',
    { p_product: input.productId, p_access_months: input.accessMonths, p_visible: input.visible },
    done,
  );
}

export function setProductPrice(cloud: CourseAdminCloud, input: SetPriceInput) {
  return call(
    cloud,
    'admin_set_product_price',
    {
      p_product: input.productId,
      p_amount_mxn: input.amountMxn,
      p_billing: input.billing,
      p_stripe_price_id: input.stripePriceId,
    },
    (data) => (typeof data === 'string' ? data : null),
  );
}

export function listInstructors(cloud: CourseAdminCloud) {
  return call(cloud, 'admin_list_instructors', undefined, (data) => {
    const rows = listOf(InstructorRowSchema)(data);
    return rows
      ? rows.map((row): AdminInstructor => ({
          userId: row.user_id,
          alias: row.alias,
          email: row.email,
          subjectCount: row.subject_count,
        }))
      : null;
  });
}

export function listSubjects(cloud: CourseAdminCloud) {
  return call(cloud, 'admin_list_subjects', undefined, (data) => {
    const rows = listOf(SubjectRowSchema)(data);
    return rows
      ? rows.map((row): AdminSubject => ({
          id: row.id,
          title: row.title,
          status: row.status,
          instructorId: row.instructor_id,
          instructorAlias: row.instructor_alias,
        }))
      : null;
  });
}

/**
 * De alumno a instructor y de vuelta. Por dentro corre set_user_role, que rechaza con 42501 y un texto que dice el
 * motivo (nadie cambia su propio rol, solo el dueño mueve a un administrador). Ese texto viaja en message para que la
 * pantalla diga el motivo real y no que falta el permiso de administrador
 */
export async function setInstructorRole(
  cloud: CourseAdminCloud,
  userId: string,
  enabled: boolean,
): Promise<CourseAdminResult<true>> {
  try {
    const reply = await cloud.rpc('admin_set_instructor_role', {
      p_user: userId,
      p_enabled: enabled,
    });
    if (!reply.error) return { ok: true, value: true };
    const failure = failureOf(reply.error);
    return !failure.ok && failure.reason === 'not_admin' && reply.error.message
      ? { ...failure, message: reply.error.message }
      : failure;
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export function assignSubjectInstructor(
  cloud: CourseAdminCloud,
  subjectId: string,
  instructorId: string | null,
) {
  return call(
    cloud,
    'admin_assign_subject_instructor',
    { p_subject: subjectId, p_instructor: instructorId },
    done,
  );
}

export function listAlerts(
  cloud: CourseAdminCloud,
  options: { includeResolved: boolean; page: number },
) {
  return call(
    cloud,
    'admin_list_alerts',
    {
      p_include_resolved: options.includeResolved,
      p_limit: COURSE_ADMIN_PAGE_SIZE,
      p_offset: options.page * COURSE_ADMIN_PAGE_SIZE,
    },
    (data): Page<AdminAlert> | null => {
      const rows = listOf(AlertRowSchema)(data);
      if (!rows) return null;
      return {
        total: rows[0]?.total ?? 0,
        rows: rows.map((row) => ({
          id: row.id,
          kind: row.kind,
          userId: row.user_id,
          alias: row.alias,
          email: row.email,
          detail: row.detail,
          createdAt: row.created_at,
          resolvedAt: row.resolved_at,
        })),
      };
    },
  );
}

export function attendAlert(cloud: CourseAdminCloud, id: number) {
  return call(cloud, 'admin_attend_alert', { p_id: id }, (data) =>
    typeof data === 'boolean' ? data : null,
  );
}

// Reseñas (G3). El admin ve todas, escondidas o no, y las esconde con motivo o las vuelve a mostrar
export type ReviewFilter = 'all' | 'visible' | 'hidden';

export interface AdminReview {
  id: string;
  subjectId: string;
  subjectTitle: string;
  rating: number;
  body: string;
  authorAlias: string | null;
  createdAt: string;
  updatedAt: string;
  hiddenAt: string | null;
  hiddenReason: string | null;
}

export function listReviews(
  cloud: CourseAdminCloud,
  options: { status: ReviewFilter; page: number },
) {
  return call(
    cloud,
    'admin_list_reviews',
    {
      p_status: options.status,
      p_limit: COURSE_ADMIN_PAGE_SIZE,
      p_offset: options.page * COURSE_ADMIN_PAGE_SIZE,
    },
    (data): Page<AdminReview> | null => {
      const rows = listOf(ReviewRowSchema)(data);
      if (!rows) return null;
      return {
        total: rows[0]?.total ?? 0,
        rows: rows.map((row) => ({
          id: row.id,
          subjectId: row.subject_id,
          subjectTitle: row.subject_title,
          rating: row.rating,
          body: row.body,
          authorAlias: row.author_alias,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          hiddenAt: row.hidden_at,
          hiddenReason: row.hidden_reason,
        })),
      };
    },
  );
}

/** Esconde (con motivo) o muestra una reseña. Devuelve si cambió algo */
export function setReviewHidden(
  cloud: CourseAdminCloud,
  review: string,
  hidden: boolean,
  reason: string | null,
) {
  return call(
    cloud,
    'admin_set_review_hidden',
    { p_review: review, p_hidden: hidden, p_reason: reason },
    (data) => (typeof data === 'boolean' ? data : null),
  );
}

// Bloques y clases para elegir un destino. Se piden con sus columnas, porque select * falla sobre blocks y
// lessons (legacy_key no se lee desde la sesión). Las políticas dejan al admin ver también lo no publicado
async function listCatalog(
  cloud: CourseAdminCloud,
  table: 'blocks' | 'lessons',
  parentColumn: 'subject_id' | 'block_id',
  parentId: string,
): Promise<CourseAdminResult<CatalogOption[]>> {
  try {
    const reply = await cloud
      .from(table)
      .select(table === 'lessons' ? 'id, title, status, is_free_sample' : 'id, title, status')
      .eq(parentColumn, parentId)
      .order('position', { ascending: true })
      .limit(500);
    if (reply.error) return failureOf(reply.error);
    const rows = listOf(CatalogOptionSchema)(reply.data);
    if (!rows) return { ok: false, reason: 'unknown' };
    return {
      ok: true,
      value: rows.map(({ is_free_sample: isFreeSample, ...row }) =>
        isFreeSample === undefined ? row : { ...row, isFreeSample },
      ),
    };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export const listBlocks = (cloud: CourseAdminCloud, subjectId: string) =>
  listCatalog(cloud, 'blocks', 'subject_id', subjectId);
export const listLessons = (cloud: CourseAdminCloud, blockId: string) =>
  listCatalog(cloud, 'lessons', 'block_id', blockId);
