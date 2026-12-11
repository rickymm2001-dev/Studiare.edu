// Transcripción de una clase para el alumno (docs/TRANSCRIPCION.md). Sale solo de lesson_transcript, que revisa la
// sesión, el dispositivo activo y el acceso vigente con la misma regla que el video, y solo entrega una transcripción
// publicada. Sin acceso no llega ningún texto, solo la razón. Si el servidor todavía no tiene la función (la migración
// 20270106000001 sin aplicar), es como si la clase no tuviera transcripción. Todo se valida con zod y nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { TRANSCRIPT_LIMITS } from '@/engines/transcript';
import { classifySessionError } from './rpcError';

export interface LessonTranscriptSegment {
  /** Estable dentro de la parte, sirve de llave en la lista */
  id: string;
  /** Segundos dentro de la parte */
  start: number;
  end: number;
  text: string;
}

export type LessonTranscriptFailure = 'none' | 'no_access' | 'device' | 'failed';

export type LessonTranscriptResult =
  | { ok: true; segments: LessonTranscriptSegment[]; corrected: boolean }
  | { ok: false; reason: LessonTranscriptFailure };

export type TranscriptCloud = Pick<SupabaseClient, 'rpc'>;

export const TranscriptSegmentSchema = z.object({
  start: z.number().min(0).max(TRANSCRIPT_LIMITS.maxSeconds),
  end: z.number().min(0).max(TRANSCRIPT_LIMITS.maxSeconds),
  text: z.string().min(1).max(TRANSCRIPT_LIMITS.maxSegmentChars),
});

const ReplySchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    corrected: z.boolean(),
    segments: z.array(TranscriptSegmentSchema).max(TRANSCRIPT_LIMITS.maxSegments),
  }),
  z.object({ ok: z.literal(false), reason: z.enum(['none', 'no_access', 'device']) }),
]);

interface RpcErrorLike {
  code?: string | undefined;
  status?: number | undefined;
  message?: string | undefined;
}

/** PostgREST contesta PGRST202 (o un 404) cuando la función no existe en la base */
export function isMissingTranscriptFunction(error: RpcErrorLike): boolean {
  return error.code === 'PGRST202' || error.code === '42883' || error.status === 404;
}

/** Los segmentos con su id, el mismo para la misma parte y posición */
export function withSegmentIds(
  part: number,
  segments: readonly z.infer<typeof TranscriptSegmentSchema>[],
): LessonTranscriptSegment[] {
  return segments.map((segment, index) => ({
    id: `${String(part)}-${String(index)}`,
    start: segment.start,
    end: Math.max(segment.start, segment.end),
    text: segment.text,
  }));
}

export async function loadLessonTranscript(
  cloud: TranscriptCloud,
  lessonId: string,
  part: number,
): Promise<LessonTranscriptResult> {
  try {
    const reply = await cloud.rpc('lesson_transcript', { p_lesson: lessonId, p_part: part });
    if (reply.error) {
      if (isMissingTranscriptFunction(reply.error)) return { ok: false, reason: 'none' };
      // Sin sesión la pestaña no se pinta. Si pasa, se trata como un fallo con reintento
      const failure = classifySessionError(reply.error);
      return { ok: false, reason: failure === 'device' ? 'device' : 'failed' };
    }
    const parsed = ReplySchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    if (!parsed.data.ok) return { ok: false, reason: parsed.data.reason };
    return {
      ok: true,
      segments: withSegmentIds(part, parsed.data.segments),
      corrected: parsed.data.corrected,
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
