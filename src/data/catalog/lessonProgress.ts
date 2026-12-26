// El avance de las clases que guarda el servidor (migración 20270121000009_lesson_seen_marks.sql). my_lesson_progress
// da, por clase, los segundos vistos, el porcentaje, si el alumno la marcó como vista y cuándo fue el último aviso.
// set_lesson_seen pone o quita la marca. La marca va aparte de lo reproducido y no cuenta como video visto.
//
// Nada lanza. Si el servidor todavía no tiene la migración, las dos funciones no existen y aquí queda unavailable.
// Quien llama sigue con lo que ya tenía (my_course_lessons y lo guardado en el dispositivo), sin romper la pantalla.
// Esa respuesta se recuerda unos minutos para no volver a preguntar en cada pantalla
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import { classifySessionError, type SessionFailure } from './rpcError';

export interface LessonProgressEntry {
  lessonId: string;
  watchedSeconds: number;
  /** De 0 a 100. Null si no se sabe */
  watchedPercent: number | null;
  /** El alumno la marcó como vista */
  seenMarked: boolean;
  /** El último aviso del reproductor. Null si solo tiene la marca */
  lastWatchedAt: string | null;
}

/** unavailable es que el servidor todavía no tiene estas funciones */
export type LessonProgressFailure = SessionFailure | 'unavailable';

export type LessonProgressResult =
  | { ok: true; progress: Map<string, LessonProgressEntry> }
  | { ok: false; reason: LessonProgressFailure };

export type SetLessonSeenFailure = LessonProgressFailure | 'no_access' | 'staff';

export type SetLessonSeenResult =
  { ok: true; seen: boolean } | { ok: false; reason: SetLessonSeenFailure };

const NumericSchema = z.union([
  z.number(),
  z
    .string()
    .regex(/^-?\d+(\.\d+)?$/)
    .transform(Number),
]);

const ProgressRowSchema = z.object({
  lesson_id: z.uuid(),
  watched_seconds: z.int().min(0),
  watched_percent: NumericSchema.nullable(),
  seen_marked: z.boolean(),
  last_watched_at: DbTimestampSchema.nullable(),
});

const SetSeenReplySchema = z.object({
  ok: z.boolean(),
  recorded: z.boolean().optional(),
  seen: z.boolean().optional(),
  reason: z.string().optional(),
});

/** Cuánto se recuerda que el servidor no tiene las funciones, antes de volver a preguntar */
export const UNAVAILABLE_MEMO_MS = 10 * 60 * 1000;

let unavailableUntil = 0;

/** Solo para pruebas. Olvida que el servidor no tenía las funciones */
export function resetLessonProgressMemo(): void {
  unavailableUntil = 0;
}

interface RpcReplyLike {
  error: unknown;
  status?: number;
}

/**
 * La función no existe en el servidor. PostgREST contesta 404 con PGRST202 cuando no la encuentra, y Postgres
 * contesta 42883 si la llamada llega a la base
 */
function isMissingFunction(reply: RpcReplyLike): boolean {
  if (typeof reply.error !== 'object' || reply.error === null) return false;
  const { code } = reply.error as { code?: unknown };
  return code === 'PGRST202' || code === '42883' || reply.status === 404;
}

const rememberUnavailable = (now: number) => {
  unavailableUntil = now + UNAVAILABLE_MEMO_MS;
};

/**
 * El avance de quien tiene la sesión, por clase. Con fresh pregunta aunque se recuerde que el servidor no tenía la
 * función, como Descargar mis datos, que no debe callar marcas por una respuesta de hace unos minutos
 */
export async function loadMyLessonProgress(
  cloud: SupabaseClient,
  now: () => number = Date.now,
  options: { fresh?: boolean } = {},
): Promise<LessonProgressResult> {
  if (options.fresh !== true && now() < unavailableUntil) {
    return { ok: false, reason: 'unavailable' };
  }
  try {
    const reply = (await cloud.rpc('my_lesson_progress')) as RpcReplyLike & { data?: unknown };
    if (reply.error) {
      if (isMissingFunction(reply)) {
        rememberUnavailable(now());
        return { ok: false, reason: 'unavailable' };
      }
      return { ok: false, reason: classifySessionError(reply.error) };
    }
    const parsed = z.array(ProgressRowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const progress = new Map<string, LessonProgressEntry>();
    for (const row of parsed.data) {
      progress.set(row.lesson_id, {
        lessonId: row.lesson_id,
        watchedSeconds: row.watched_seconds,
        watchedPercent: row.watched_percent,
        seenMarked: row.seen_marked,
        lastWatchedAt: row.last_watched_at,
      });
    }
    return { ok: true, progress };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Marca o desmarca una clase como vista */
export async function setLessonSeen(
  cloud: SupabaseClient,
  lessonId: string,
  seen: boolean,
  now: () => number = Date.now,
): Promise<SetLessonSeenResult> {
  if (now() < unavailableUntil) return { ok: false, reason: 'unavailable' };
  try {
    const reply = (await cloud.rpc('set_lesson_seen', {
      p_lesson: lessonId,
      p_seen: seen,
    })) as RpcReplyLike & { data?: unknown };
    if (reply.error) {
      if (isMissingFunction(reply)) {
        rememberUnavailable(now());
        return { ok: false, reason: 'unavailable' };
      }
      return { ok: false, reason: classifySessionError(reply.error) };
    }
    const parsed = SetSeenReplySchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    const body = parsed.data;
    if (!body.ok) {
      if (body.reason === 'device' || body.reason === 'no_access') {
        return { ok: false, reason: body.reason };
      }
      return { ok: false, reason: 'failed' };
    }
    // Quien administra la clase sin acceso de alumno no deja marca
    if (body.recorded !== true) return { ok: false, reason: 'staff' };
    return { ok: true, seen: body.seen ?? seen };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
