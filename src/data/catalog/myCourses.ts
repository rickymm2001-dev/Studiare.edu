// Mis cursos (C2). Lee lo que el alumno tiene, siempre con la sesión y desde el dispositivo activo. my_access
// da los accesos vigentes (para decir qué cubre cada uno y cuándo vence), my_course_lessons da las clases con
// acceso agrupadas en materia, bloque y clase con lo visto, y my_orders da las compras. Nada lanza. Un fallo
// es unauthorized (sin sesión), device (otro dispositivo es el activo) o failed.
// A las clases se les suma el avance de my_lesson_progress (lessonProgress.ts), que trae además la marca de clase
// vista. Si el servidor todavía no tiene esa función, las clases salen igual, con lo que da my_course_lessons.
// my_expired_access (20270121000008) da lo que ya venció o se quitó, para la sección Vencidos. Si el servidor todavía
// no la tiene contesta failed y la sección no sale
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { CatalogSlugSchema, DbTimestampSchema } from '@/data/schemas/catalog';
import {
  type AccessScope,
  type AccessSource,
  MyAccessRowSchema,
  MyOrderRowSchema,
  type OrderMethod,
  type OrderStatus,
  type ProductKind,
} from '@/data/schemas/commerce';
import { loadMyLessonProgress } from './lessonProgress';
import { classifySessionError, type SessionFailure } from './rpcError';

export type MyDataFailure = SessionFailure;

// ---------------------------------------------------------------------------------------------------
// Accesos vigentes
// ---------------------------------------------------------------------------------------------------

/** Un acceso vigente de my_access. Herramientas y todos los cursos no llevan título */
export interface AccessEntry {
  scope: AccessScope;
  subjectId: string | null;
  blockId: string | null;
  lessonId: string | null;
  title: string | null;
  subjectTitle: string | null;
  startsAt: string;
  endsAt: string;
  source: AccessSource;
}

export type MyAccessResult =
  { ok: true; access: AccessEntry[] } | { ok: false; reason: MyDataFailure };

export async function loadMyAccess(cloud: SupabaseClient): Promise<MyAccessResult> {
  try {
    const reply = await cloud.rpc('my_access');
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(MyAccessRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      access: parsed.data.map((row) => ({
        scope: row.scope,
        subjectId: row.subject_id,
        blockId: row.block_id,
        lessonId: row.lesson_id,
        title: row.title,
        subjectTitle: row.subject_title,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        source: row.source,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ---------------------------------------------------------------------------------------------------
// Clases con acceso
// ---------------------------------------------------------------------------------------------------

const NumericSchema = z.union([
  z.number(),
  z
    .string()
    .regex(/^-?\d+(\.\d+)?$/)
    .transform(Number),
]);

const CourseLessonRowSchema = z.object({
  subject_id: z.uuid(),
  subject_slug: CatalogSlugSchema,
  subject_title: z.string(),
  subject_position: z.int(),
  block_id: z.uuid(),
  block_slug: CatalogSlugSchema,
  block_title: z.string(),
  block_position: z.int(),
  lesson_id: z.uuid(),
  lesson_title: z.string(),
  lesson_description: z.string(),
  lesson_position: z.int(),
  duration_seconds: z.int().nullable(),
  ends_at: DbTimestampSchema,
  watched_seconds: z.int().min(0),
  /** Null es desconocido, una clase sin video o sin duración. No es cero */
  watched_percent: NumericSchema.nullable(),
});

export interface MyLesson {
  id: string;
  title: string;
  description: string;
  position: number;
  durationSeconds: number | null;
  /** El fin más lejano de los accesos que cubren esta clase */
  endsAt: string;
  watchedSeconds: number;
  /** De 0 a 100. Null si no se sabe */
  watchedPercent: number | null;
  /** El alumno la marcó como vista. Va aparte de lo reproducido. Sin dato es que no está marcada */
  seenMarked?: boolean;
  /** El último aviso del reproductor que guardó el servidor. Null o sin dato si no hay */
  lastWatchedAt?: string | null;
}

export interface MyBlock {
  id: string;
  slug: string;
  title: string;
  position: number;
  lessons: MyLesson[];
}

export interface MySubject {
  id: string;
  slug: string;
  title: string;
  position: number;
  blocks: MyBlock[];
}

export interface MyCourses {
  subjects: MySubject[];
  /**
   * El servidor ya guarda la marca de clase vista (my_lesson_progress contestó). En false o sin dato no se ofrece
   * marcar, porque no habría dónde guardarlo
   */
  seenMarksAvailable?: boolean;
}

export type MyCourseLessonsResult =
  { ok: true; courses: MyCourses } | { ok: false; reason: MyDataFailure };

/** Agrupa los renglones de my_course_lessons. Respeta el orden en que llegan, que ya es el del catálogo */
export async function loadMyCourseLessons(cloud: SupabaseClient): Promise<MyCourseLessonsResult> {
  try {
    // Las dos lecturas salen juntas. La del avance nunca lanza, y si falla las clases salen sin ella
    const [reply, extra] = await Promise.all([
      cloud.rpc('my_course_lessons'),
      loadMyLessonProgress(cloud),
    ]);
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(CourseLessonRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const progress = extra.ok ? extra.progress : null;

    const subjects: MySubject[] = [];
    const subjectById = new Map<string, MySubject>();
    const blockById = new Map<string, MyBlock>();
    for (const row of parsed.data) {
      let subject = subjectById.get(row.subject_id);
      if (!subject) {
        subject = {
          id: row.subject_id,
          slug: row.subject_slug,
          title: row.subject_title,
          position: row.subject_position,
          blocks: [],
        };
        subjectById.set(row.subject_id, subject);
        subjects.push(subject);
      }
      let block = blockById.get(row.block_id);
      if (!block) {
        block = {
          id: row.block_id,
          slug: row.block_slug,
          title: row.block_title,
          position: row.block_position,
          lessons: [],
        };
        blockById.set(row.block_id, block);
        subject.blocks.push(block);
      }
      const own = progress?.get(row.lesson_id);
      block.lessons.push({
        id: row.lesson_id,
        title: row.lesson_title,
        description: row.lesson_description,
        position: row.lesson_position,
        durationSeconds: row.duration_seconds,
        endsAt: row.ends_at,
        watchedSeconds: Math.max(row.watched_seconds, own?.watchedSeconds ?? 0),
        // my_lesson_progress sabe el porcentaje también cuando el servidor no conoce la duración del video
        watchedPercent: row.watched_percent ?? own?.watchedPercent ?? null,
        seenMarked: own?.seenMarked ?? false,
        lastWatchedAt: own?.lastWatchedAt ?? null,
      });
    }
    return { ok: true, courses: { subjects, seenMarksAvailable: progress !== null } };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ---------------------------------------------------------------------------------------------------
// Accesos vencidos o quitados
// ---------------------------------------------------------------------------------------------------

/**
 * Cómo terminó un acceso. expired es que llegó a su fecha, refunded que se quitó por una devolución y revoked que se
 * quitó por otra razón. El servidor no dice cuál
 */
export type ExpiredAccessState = 'expired' | 'refunded' | 'revoked';

const ExpiredAccessRowSchema = z.object({
  scope: z.enum(['lesson', 'block', 'subject']),
  subject_id: z.uuid(),
  subject_slug: CatalogSlugSchema,
  subject_title: z.string(),
  block_id: z.uuid().nullable(),
  block_title: z.string().nullable(),
  lesson_id: z.uuid().nullable(),
  lesson_title: z.string().nullable(),
  ended_at: DbTimestampSchema,
  state: z.enum(['expired', 'refunded', 'revoked']),
  listed: z.boolean(),
});

/** Un acceso a un curso, una unidad o una clase que ya terminó y que hoy no está cubierto por otro vigente */
export interface ExpiredAccess {
  scope: 'lesson' | 'block' | 'subject';
  subjectId: string;
  subjectSlug: string;
  subjectTitle: string;
  blockId: string | null;
  blockTitle: string | null;
  lessonId: string | null;
  lessonTitle: string | null;
  /** Cuándo venció o cuándo se quitó */
  endedAt: string;
  state: ExpiredAccessState;
  /** El curso sigue a la venta, así que su página existe */
  listed: boolean;
}

export type MyExpiredAccessResult =
  { ok: true; expired: ExpiredAccess[] } | { ok: false; reason: MyDataFailure };

/** Lo vencido y lo quitado del alumno, lo más reciente primero. Nunca trae por qué se quitó */
export async function loadMyExpiredAccess(cloud: SupabaseClient): Promise<MyExpiredAccessResult> {
  try {
    const reply = await cloud.rpc('my_expired_access');
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(ExpiredAccessRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      expired: parsed.data.map((row) => ({
        scope: row.scope,
        subjectId: row.subject_id,
        subjectSlug: row.subject_slug,
        subjectTitle: row.subject_title,
        blockId: row.block_id,
        blockTitle: row.block_title,
        lessonId: row.lesson_id,
        lessonTitle: row.lesson_title,
        endedAt: row.ended_at,
        state: row.state,
        listed: row.listed,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ---------------------------------------------------------------------------------------------------
// Compras
// ---------------------------------------------------------------------------------------------------

export interface MyOrder {
  id: string;
  productId: string;
  kind: ProductKind;
  /** Título de la clase, el bloque o la materia, o el nombre del plan */
  title: string | null;
  listPriceMxn: number;
  creditsAppliedMxn: number;
  chargedMxn: number;
  method: OrderMethod | null;
  status: OrderStatus;
  createdAt: string;
  paidAt: string | null;
  expiresAt: string | null;
}

export type MyOrdersResult = { ok: true; orders: MyOrder[] } | { ok: false; reason: MyDataFailure };

export async function loadMyOrders(cloud: SupabaseClient): Promise<MyOrdersResult> {
  try {
    const reply = await cloud.rpc('my_orders');
    if (reply.error) return { ok: false, reason: classifySessionError(reply.error) };
    const parsed = z.array(MyOrderRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      orders: parsed.data.map((row) => ({
        id: row.id,
        productId: row.product_id,
        kind: row.kind,
        title: row.title,
        listPriceMxn: row.list_price_mxn,
        creditsAppliedMxn: row.credits_applied_mxn,
        chargedMxn: row.charged_mxn,
        method: row.method,
        status: row.status,
        createdAt: row.created_at,
        paidAt: row.paid_at,
        expiresAt: row.expires_at,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/**
 * Lo que hace falta de una compra para saber si de verdad espera un pago. Lo cumplen MyOrder, la compra con carrito
 * de my_checkout_status y la orden que ve el admin
 */
export interface PaymentWait {
  status: string;
  method: string | null;
  /** Cuándo se abrió la compra. null si quien pregunta no lo trae, y entonces el plazo se mide desde ahora */
  createdAt: string | null;
  expiresAt: string | null;
}

/**
 * Una preferencia de Mercado Pago que nadie pagó vence a los 60 minutos de abrirse. Cuando el alumno saca ahí una
 * ficha de OXXO o los datos de una transferencia, el servidor alarga el vencimiento a días. Dos horas separa las dos
 */
const SLIP_MIN_MS = 2 * 60 * 60 * 1000;

/**
 * Si la compra tiene una ficha o unos datos de transferencia que el alumno puede pagar después. Con tarjeta nunca,
 * porque se cobra en el momento. Con OXXO y SPEI de Stripe siempre. Con Mercado Pago solo si su vencimiento quedó a
 * más de dos horas de cuando se abrió
 */
export function hasPaymentSlip(
  order: Pick<PaymentWait, 'method' | 'createdAt' | 'expiresAt'>,
  now: Date,
): boolean {
  if (order.method === 'oxxo' || order.method === 'spei') return true;
  if (order.method !== 'mercadopago' || order.expiresAt === null) return false;
  const from = order.createdAt === null ? now.getTime() : Date.parse(order.createdAt);
  return Date.parse(order.expiresAt) - from > SLIP_MIN_MS;
}

/**
 * La regla única de «de verdad espera un pago». Pendiente y con ficha. Una pendiente con tarjeta, o con Mercado Pago
 * sin ficha, es que el alumno abrió la página de pago y no terminó. No hay nada que cobrar ni que enseñarle, lo que
 * eligió sigue en su carrito y puede pagar con otra forma.
 *
 * El vencimiento solo se mira aquí con Mercado Pago, donde nadie cierra la compra cuando la ficha vence. En Stripe la
 * cierra el aviso de pago, y la fecha guardada no siempre es la del pago. Una transferencia SPEI guarda el fin de la
 * sesión (un día) pero su CLABE no vence y sí se acredita después, así que un OXXO o un SPEI pendiente sigue en espera
 * aunque esa fecha ya haya pasado
 */
export function isAwaitingPayment(order: PaymentWait, now: Date): boolean {
  if (order.status !== 'pending' || !hasPaymentSlip(order, now)) return false;
  if (order.method !== 'mercadopago') return true;
  return order.expiresAt !== null && Date.parse(order.expiresAt) > now.getTime();
}

/**
 * La fecha de vencimiento que sí se le puede decir al alumno, o null. Una fecha que ya pasó no se dice. En una
 * transferencia SPEI de Stripe la fecha guardada es el fin de la sesión y la compra sigue en espera después de ella
 */
export function upcomingDue(expiresAt: string | null, now: Date): string | null {
  return expiresAt !== null && Date.parse(expiresAt) > now.getTime() ? expiresAt : null;
}

/**
 * Si sin la fecha en que se abrió no se sabe si hay ficha. Una de Mercado Pago a la que le quedan menos de dos horas se ve
 * igual que una página de pago que nadie terminó
 */
export function needsOpenedAt(order: PaymentWait, now: Date): boolean {
  return (
    order.createdAt === null &&
    order.status === 'pending' &&
    order.method === 'mercadopago' &&
    upcomingDue(order.expiresAt, now) !== null &&
    !hasPaymentSlip(order, now)
  );
}

/** Las compras que siguen en espera de pago, con la regla de isAwaitingPayment */
export function pendingOrders(orders: readonly MyOrder[], now: Date): MyOrder[] {
  return orders.filter((order) => isAwaitingPayment(order, now));
}
