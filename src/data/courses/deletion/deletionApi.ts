// Capa de datos de eliminar un curso. Cada llamada es una función de la base que revisa por dentro la sesión, el rol, el
// dispositivo y de quién es el curso (migración 20270208000001_course_deletion.sql). Aquí solo se llaman, se validan con zod
// y se traducen sus errores. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { isMissingFunction } from '@/data/catalog/rpcError';
import type {
  AdminDeletions,
  CourseDeletionApi,
  DeletionImpact,
  DeletionResult,
  MyDeletions,
} from './types';

export type DeletionCloud = Pick<SupabaseClient, 'rpc'>;

const Count = z.coerce.number().int().nonnegative();
const When = z.string().min(10);
const counts = {
  active_students: Count,
  all_courses_students: Count,
  purchases: Count,
  open_orders: Count,
};

const ImpactSchema = z
  .object({ ...counts, removed: z.boolean(), has_request: z.boolean() })
  .transform((row): DeletionImpact => ({
    activeStudents: row.active_students,
    allCoursesStudents: row.all_courses_students,
    purchases: row.purchases,
    openOrders: row.open_orders,
    removed: row.removed,
    hasRequest: row.has_request,
  }));

const AdminSchema = z
  .object({
    pending: z.array(
      z.object({
        ...counts,
        id: z.uuid(),
        subject_id: z.uuid(),
        title: z.string(),
        requested_by: z.string().nullable(),
        reason: z.string(),
        created_at: When,
      }),
    ),
    removed: z.array(
      z.object({
        subject_id: z.uuid(),
        title: z.string(),
        instructor: z.string().nullable(),
        reason: z.string(),
        removed_by: z.string().nullable(),
        removed_at: When,
        status_before: z.enum(['draft', 'pending', 'published', 'hidden']),
        requested: z.boolean(),
      }),
    ),
  })
  .transform((value): AdminDeletions => ({
    pending: value.pending.map((row) => ({
      id: row.id,
      subjectId: row.subject_id,
      title: row.title,
      requestedBy: row.requested_by,
      reason: row.reason,
      createdAt: row.created_at,
      activeStudents: row.active_students,
      allCoursesStudents: row.all_courses_students,
      purchases: row.purchases,
      openOrders: row.open_orders,
    })),
    removed: value.removed.map((row) => ({
      subjectId: row.subject_id,
      title: row.title,
      instructor: row.instructor,
      reason: row.reason,
      removedBy: row.removed_by,
      removedAt: row.removed_at,
      statusBefore: row.status_before,
      requested: row.requested,
    })),
  }));

const MineSchema = z
  .object({
    pending: z.array(
      z.object({ id: z.uuid(), subject_id: z.uuid(), reason: z.string(), created_at: When }),
    ),
    removed: z.array(z.object({ subject_id: z.uuid(), removed_at: When })),
    notices: z.array(
      z.object({
        id: z.number().int().positive(),
        outcome: z.enum(['approved', 'rejected', 'removed', 'restored']),
        subject_id: z.uuid(),
        title: z.string(),
        note: z.string().nullable(),
        created_at: When,
      }),
    ),
  })
  .transform((value): MyDeletions => ({
    pending: value.pending.map((row) => ({
      id: row.id,
      subjectId: row.subject_id,
      reason: row.reason,
      createdAt: row.created_at,
    })),
    removed: value.removed.map((row) => ({
      subjectId: row.subject_id,
      removedAt: row.removed_at,
    })),
    notices: value.notices.map((row) => ({
      id: row.id,
      outcome: row.outcome,
      subjectId: row.subject_id,
      title: row.title,
      note: row.note,
      createdAt: row.created_at,
    })),
  }));

interface RpcError {
  code?: string | undefined;
  hint?: string | null | undefined;
}

function failureOf(error: RpcError): DeletionResult<never> {
  if (isMissingFunction(error)) return { ok: false, reason: 'unavailable' };
  const hint = error.hint ? { hint: error.hint } : {};
  if (error.code === '42501') {
    // Lo ajeno y lo que no existe contestan igual, con el hint not_found
    return { ok: false, reason: error.hint === 'not_found' ? 'not_found' : 'denied' };
  }
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  if (error.code === '22023') return { ok: false, reason: 'invalid', ...hint };
  // Sin código es que la petición ni llegó al servidor
  return { ok: false, reason: error.code ? 'unknown' : 'network' };
}

/** Arma el objeto con una función que da el cliente de la nube. null es que esta copia no tiene nube */
export function createCourseDeletionApi(
  getCloud: () => Promise<DeletionCloud | null>,
): CourseDeletionApi {
  async function call<S extends z.ZodType>(
    schema: S,
    fn: string,
    args?: Record<string, unknown>,
  ): Promise<DeletionResult<z.infer<S>>> {
    try {
      const cloud = await getCloud();
      if (!cloud) return { ok: false, reason: 'unavailable' };
      const reply = await cloud.rpc(fn, args);
      if (reply.error) return failureOf(reply.error);
      const parsed = schema.safeParse(reply.data);
      return parsed.success ? { ok: true, value: parsed.data } : { ok: false, reason: 'unknown' };
    } catch {
      return { ok: false, reason: 'network' };
    }
  }
  // Las que no contestan nada. Lo que venga es que se hizo
  const Done = z.unknown().transform((): true => true);
  const decision = (requestId: string, choice: 'approve' | 'reject', note: string) => ({
    p_request: requestId,
    p_decision: choice,
    p_note: note.trim(),
  });
  return {
    impact: (subjectId) =>
      call(ImpactSchema, 'admin_course_deletion_impact', { p_subject: subjectId }),
    list: () => call(AdminSchema, 'admin_course_deletions'),
    approve: (requestId, note) =>
      call(
        z.enum(['approved', 'stale']),
        'admin_resolve_course_deletion',
        decision(requestId, 'approve', note),
      ),
    reject: (requestId, note) =>
      call(Done, 'admin_resolve_course_deletion', decision(requestId, 'reject', note)),
    remove: (subjectId, reason) =>
      call(Done, 'admin_remove_course', { p_subject: subjectId, p_reason: reason.trim() }),
    restore: (subjectId) => call(Done, 'admin_restore_course', { p_subject: subjectId }),
    mine: () => call(MineSchema, 'instr_course_deletions'),
    request: (subjectId, reason) =>
      call(z.uuid(), 'instr_request_course_deletion', {
        p_subject: subjectId,
        p_reason: reason.trim(),
      }),
    cancel: (requestId) => call(Done, 'instr_cancel_course_deletion', { p_request: requestId }),
    dismissNotice: (noticeId) =>
      call(Done, 'instr_dismiss_course_deletion_notice', { p_notice: noticeId }),
  };
}

/** Del alumno. Los cursos eliminados de los que todavía tiene acceso. Si algo falla, ninguno, porque solo es una marca */
export async function loadMyRemovedCourses(cloud: DeletionCloud): Promise<ReadonlySet<string>> {
  try {
    const reply = await cloud.rpc('my_removed_courses');
    const parsed = z.array(z.uuid()).safeParse(reply.data);
    return new Set(!reply.error && parsed.success ? parsed.data : []);
  } catch {
    return new Set();
  }
}
