// Capa de datos de la aprobación de cursos, las clases de muestra y los precios en borrador (contrato en types.ts). Cada
// llamada es una función de la base que pide sesión, rol admin o dueño y dispositivo activo por dentro (migración
// 20270110000001_course_approval.sql). Aquí solo se llaman, se validan con zod y se traducen sus errores. Nada lanza.
// Los precios en borrador no cambian nada de la tienda, ponerlos de verdad es otra llamada (setProductPrice)
import { z } from 'zod';
import type { CourseAdminCloud, CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import type { ApprovalReply, DraftRow, NodeKind, PendingCount, PriceDraft } from './types';

const Count = z.coerce.number().int().nonnegative();

const ApprovalReplySchema = z.object({
  approved: Count,
  missing_price: z.array(z.object({ lesson_id: z.uuid(), title: z.string() })),
});

const PendingCountSchema = z.object({ lessons: Count, subjects: Count });

const PriceDraftSchema = z.object({
  rows: z.array(
    z.object({
      key: z.string().regex(/^(subject|block|lesson):/),
      amount_mxn: z.number().positive().nullable(),
      months: z.number().int().min(1).max(36).nullable(),
    }),
  ),
  saved_at: z.string().min(10),
});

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

// read regresa el valor envuelto, porque un curso sin borrador contesta null y eso no es un error
async function call<T>(
  cloud: CourseAdminCloud,
  fn: string,
  args: Record<string, unknown> | undefined,
  read: (data: unknown) => { value: T } | null,
): Promise<CourseAdminResult<T>> {
  try {
    const reply = await cloud.rpc(fn, args);
    if (reply.error) return failureOf(reply.error);
    const found = read(reply.data);
    return found === null ? { ok: false, reason: 'unknown' } : { ok: true, value: found.value };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

const done = () => ({ value: true as const });

/**
 * Aprueba una clase, una unidad o el curso con lo pendiente que tenga dentro. Las clases sin precio que no son de muestra
 * siguen pendientes y vienen en missingPrice. Un borrador que el instructor no ha enviado contesta invalid
 */
export function approve(cloud: CourseAdminCloud, kind: NodeKind, id: string) {
  return call<ApprovalReply>(
    cloud,
    'admin_approve_course_node',
    { p_kind: kind, p_id: id },
    (data) => {
      const parsed = ApprovalReplySchema.safeParse(data);
      if (!parsed.success) return null;
      return {
        value: {
          approved: parsed.data.approved,
          missingPrice: parsed.data.missing_price.map((lesson) => ({
            lessonId: lesson.lesson_id,
            title: lesson.title,
          })),
        },
      };
    },
  );
}

/** Cuántas clases y en cuántos cursos esperan aprobación */
export function pendingCount(cloud: CourseAdminCloud) {
  return call<PendingCount>(cloud, 'admin_pending_counts', undefined, (data) => {
    const parsed = PendingCountSchema.safeParse(data);
    return parsed.success ? { value: parsed.data } : null;
  });
}

/**
 * Pone a la vista u oculta un curso, una unidad o una clase ya aprobados, con la misma función del panel del instructor
 * (instr_set_status). La base contesta invalid, con su texto, si no tiene nada que enseñar, como una clase sin archivos
 */
export function setVisible(cloud: CourseAdminCloud, kind: NodeKind, id: string, visible: boolean) {
  const status = visible ? 'published' : 'hidden';
  return call<true>(
    cloud,
    'instr_set_status',
    { p_kind: kind, p_id: id, p_status: status },
    (data) => (data === status ? { value: true } : null),
  );
}

/** Marca o desmarca como muestra una clase, o todas las de una unidad o un curso. Devuelve cuántas cambiaron */
export function setSample(cloud: CourseAdminCloud, kind: NodeKind, id: string, on: boolean) {
  return call<number>(
    cloud,
    'admin_set_free_sample',
    { p_kind: kind, p_id: id, p_on: on },
    (data) => {
      const parsed = z.number().int().nonnegative().safeParse(data);
      return parsed.success ? { value: parsed.data } : null;
    },
  );
}

/** Los precios en borrador de un curso. null es que no tiene */
export function readDraft(cloud: CourseAdminCloud, subjectId: string) {
  return call<PriceDraft | null>(
    cloud,
    'admin_read_price_draft',
    { p_subject: subjectId },
    (data) => {
      if (data === null || data === undefined) return { value: null };
      const parsed = PriceDraftSchema.safeParse(data);
      if (!parsed.success) return null;
      return {
        value: {
          rows: parsed.data.rows.map((row) => ({
            key: row.key,
            amountMxn: row.amount_mxn,
            months: row.months,
          })),
          savedAt: parsed.data.saved_at,
        },
      };
    },
  );
}

/** Guarda el borrador completo del curso, en lugar del que hubiera */
export function saveDraft(cloud: CourseAdminCloud, subjectId: string, rows: readonly DraftRow[]) {
  return call<true>(
    cloud,
    'admin_save_price_draft',
    {
      p_subject: subjectId,
      p_rows: rows.map((row) => ({
        key: row.key,
        amount_mxn: row.amountMxn,
        months: row.months,
      })),
    },
    done,
  );
}

export function clearDraft(cloud: CourseAdminCloud, subjectId: string) {
  return call<true>(cloud, 'admin_clear_price_draft', { p_subject: subjectId }, done);
}
