// Capa de datos de los próximos cursos en el panel del admin (contrato en types.ts). Cada llamada es una función de la
// base que pide sesión, rol admin y dispositivo activo por dentro (migración 20270111000004_upcoming_admin.sql). Aquí solo
// se llaman, se validan con zod y se traducen sus errores. Nada lanza. Los registros de cada curso los trae
// src/data/waitlist/waitlistAdmin.ts, filtrados por su slug. El aviso de que un curso ya abrió (openPreview y notifyOpen)
// viene de 20270122000004_student_emails.sql
import { z } from 'zod';
import type { CourseAdminCloud, CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import type {
  UpcomingOpenNotice,
  UpcomingOpenPreview,
  UpcomingSurvey,
  UpcomingSurveyInput,
} from './types';

const Count = z.coerce.number().int().min(0);
const Counts = z.record(z.string(), Count);

const SurveyRowSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  blurb: z.string(),
  terms: z.string(),
  active: z.boolean(),
  coupon_code: z.string().nullable(),
  discount_pct: Count,
  discount_days: Count,
  // Sin coerce, porque null es sin tope y no un cero
  code_limit: z.number().int().nullable(),
  registered: Count,
  interests: Counts,
  stages: Counts,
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

// Las escrituras contestan si algo cambió. Guardar lo mismo o repetir un clic también es que quedó como se pidió
const done = (data: unknown): true | null => (typeof data === 'boolean' ? true : null);

const fields = (input: UpcomingSurveyInput) => ({
  p_title: input.title,
  p_blurb: input.blurb,
  p_terms: input.terms,
  p_coupon_code: input.couponCode,
  p_discount_pct: input.discountPct,
  p_discount_days: input.discountDays,
  p_code_limit: input.codeLimit,
});

/** Los próximos cursos que no se han eliminado, activos y apagados, con sus conteos */
export function list(cloud: CourseAdminCloud) {
  return call(cloud, 'admin_list_upcoming', undefined, (data) => {
    const parsed = z.array(SurveyRowSchema).safeParse(data ?? []);
    if (!parsed.success) return null;
    return parsed.data.map((row): UpcomingSurvey => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      blurb: row.blurb,
      terms: row.terms,
      active: row.active,
      couponCode: row.coupon_code,
      discountPct: row.discount_pct,
      discountDays: row.discount_days,
      codeLimit: row.code_limit,
      registered: row.registered,
      interests: row.interests,
      stages: row.stages,
    }));
  });
}

/** Lo crea apagado y devuelve su id. Sale en la página hasta que se activa */
export function create(cloud: CourseAdminCloud, input: UpcomingSurveyInput) {
  return call(cloud, 'admin_create_upcoming', fields(input), (data) => {
    const parsed = z.uuid().safeParse(data);
    return parsed.success ? parsed.data : null;
  });
}

export function update(cloud: CourseAdminCloud, id: string, input: UpcomingSurveyInput) {
  return call(cloud, 'admin_update_upcoming', { p_id: id, ...fields(input) }, done);
}

export function setActive(cloud: CourseAdminCloud, id: string, active: boolean) {
  return call(cloud, 'admin_set_upcoming_active', { p_id: id, p_active: active }, done);
}

export function remove(cloud: CourseAdminCloud, id: string) {
  return call(cloud, 'admin_remove_upcoming', { p_id: id }, done);
}

const OpenPreviewSchema = z.object({
  total: Count,
  already: Count,
  pending: Count,
  with_code: Count,
  opted_out: Count,
  coupon_code: z.string().nullable(),
  coupon_ready: z.boolean(),
  delivery: z.enum(['off', 'paused', 'on']),
  suggested: z.string().nullable(),
  subjects: z.array(z.object({ slug: z.string().min(1), title: z.string() })),
});

const OpenNoticeSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), queued: Count, with_code: Count }),
  z.object({
    ok: z.literal(false),
    reason: z.enum(['subject_not_published', 'delivery_off', 'coupon_missing']),
  }),
]);

/** A cuántas personas les llegaría el aviso de que el curso ya abrió. Solo lee, no manda ni encola nada */
export function openPreview(cloud: CourseAdminCloud, id: string) {
  return call(
    cloud,
    'admin_upcoming_open_preview',
    { p_upcoming: id },
    (data): UpcomingOpenPreview | null => {
      const parsed = OpenPreviewSchema.safeParse(data);
      if (!parsed.success) return null;
      const row = parsed.data;
      return {
        total: row.total,
        already: row.already,
        pending: row.pending,
        withCode: row.with_code,
        optedOut: row.opted_out,
        couponCode: row.coupon_code,
        couponReady: row.coupon_ready,
        delivery: row.delivery,
        suggested: row.suggested,
        subjects: row.subjects,
      };
    },
  );
}

/**
 * Encola el aviso de apertura a los registros de ese curso próximo que no lo han recibido. Manda correos a personas, así
 * que la pantalla lo llama solo después de que el admin confirma. Repetirlo no manda nada dos veces
 */
export function notifyOpen(cloud: CourseAdminCloud, id: string, subjectSlug: string) {
  return call(
    cloud,
    'admin_notify_upcoming_open',
    { p_upcoming: id, p_subject_slug: subjectSlug },
    (data): UpcomingOpenNotice | null => {
      const parsed = OpenNoticeSchema.safeParse(data);
      if (!parsed.success) return null;
      return parsed.data.ok
        ? { sent: true, queued: parsed.data.queued, withCode: parsed.data.with_code }
        : { sent: false, reason: parsed.data.reason };
    },
  );
}
