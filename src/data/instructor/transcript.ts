// La transcripción de una clase en el panel del instructor (docs/TRANSCRIPCION.md). Tres funciones de la base que piden
// sesión, rol instructor o admin, dispositivo activo y que la materia sea suya (migración 20270106000001). Aquí solo se
// llaman, se validan con zod y se traducen sus errores. Nada lanza. Si el servidor todavía no tiene las funciones, el
// fallo es unavailable y la pantalla lo dice con calma
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { loadCloud } from '@/data/cloud/client';
import { DbTimestampSchema } from '@/data/schemas/catalog';
import { cleanCues, TRANSCRIPT_LIMITS, type TranscriptCue } from '@/engines/transcript';
import { isMissingTranscriptFunction, TranscriptSegmentSchema } from '../catalog/lessonTranscript';
import type { InstructorFailure } from './instructorApi';

export type TranscriptEditorCloud = Pick<SupabaseClient, 'rpc'>;

/** Los hints con los que la base explica qué corregir */
export const TRANSCRIPT_HINTS = [
  'invalid_segments',
  'empty_transcript',
  'too_many_segments',
  'invalid_time',
  'segment_order',
  'segment_empty',
  'segment_too_long',
  'segment_html',
  'invalid_source',
  'invalid_part',
  'no_transcript',
  'not_found',
] as const;
export type TranscriptHint = (typeof TRANSCRIPT_HINTS)[number];

export type TranscriptEditorFailure = InstructorFailure | 'unavailable';
export type TranscriptEditorResult<T> =
  { ok: true; value: T } | { ok: false; reason: TranscriptEditorFailure; hint?: TranscriptHint };

/** De dónde vino. upload es un archivo o texto del instructor, auto el servicio de voz a texto */
export type TranscriptSource = 'upload' | 'auto';

export interface TranscriptState {
  source: TranscriptSource;
  corrected: boolean;
  published: boolean;
  publishedAt: string | null;
  updatedAt: string;
  /**
   * El video de esa parte cambió después de guardarla, así que sus tiempos pueden no cuadrar. La base la regresó a
   * borrador y sin corregir (migración 20270209000002). Publicarla o guardar la corrección lo quita. Sin esa migración
   * el servidor no lo manda y queda en falso
   */
  videoChanged: boolean;
}

export interface EditorTranscript extends TranscriptState {
  cues: TranscriptCue[];
}

interface RpcError {
  code?: string | undefined;
  status?: number | undefined;
  message?: string | undefined;
  hint?: string | undefined;
}

const knownHint = (hint: string | undefined): TranscriptHint | undefined =>
  (TRANSCRIPT_HINTS as readonly string[]).includes(hint ?? '')
    ? (hint as TranscriptHint)
    : undefined;

function failureOf(error: RpcError): TranscriptEditorResult<never> {
  if (isMissingTranscriptFunction(error)) return { ok: false, reason: 'unavailable' };
  const hint = knownHint(error.hint);
  if (error.code === '42501') {
    // Lo ajeno y lo que no existe contestan igual, con el hint not_found
    return error.hint === 'not_found'
      ? { ok: false, reason: 'not_found', hint: 'not_found' }
      : { ok: false, reason: 'not_instructor' };
  }
  if (error.code === '28000') return { ok: false, reason: 'no_session' };
  if (error.code === '22023') return { ok: false, reason: 'invalid', ...(hint ? { hint } : {}) };
  if (!error.code) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'unknown' };
}

const StateSchema = z.object({
  source: z.enum(['upload', 'auto']),
  corrected: z.boolean(),
  published: z.boolean(),
  published_at: DbTimestampSchema.nullable(),
  updated_at: DbTimestampSchema,
  video_changed: z.boolean().optional(),
});

const DetailSchema = StateSchema.extend({
  segments: z.array(TranscriptSegmentSchema).max(TRANSCRIPT_LIMITS.maxSegments),
});

const toState = (row: z.infer<typeof StateSchema>): TranscriptState => ({
  source: row.source,
  corrected: row.corrected,
  published: row.published,
  publishedAt: row.published_at,
  updatedAt: row.updated_at,
  videoChanged: row.video_changed ?? false,
});

async function call<T>(
  cloud: TranscriptEditorCloud,
  fn: string,
  args: Record<string, unknown>,
  read: (data: unknown) => { ok: true; value: T } | null,
): Promise<TranscriptEditorResult<T>> {
  try {
    const reply = await cloud.rpc(fn, args);
    if (reply.error) return failureOf(reply.error);
    return read(reply.data) ?? { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** La transcripción de una parte, publicada o en borrador. null si esa parte no tiene */
export function getLessonTranscript(
  cloud: TranscriptEditorCloud,
  lessonId: string,
  part: number,
): Promise<TranscriptEditorResult<EditorTranscript | null>> {
  return call(
    cloud,
    'instructor_lesson_transcript',
    { p_lesson: lessonId, p_part: part },
    (data) => {
      if (data === null) return { ok: true, value: null };
      const parsed = DetailSchema.safeParse(data);
      if (!parsed.success) return null;
      return {
        ok: true,
        value: {
          ...toState(parsed.data),
          cues: parsed.data.segments.map((segment) => ({ ...segment })),
        },
      };
    },
  );
}

/**
 * Guarda la transcripción de una parte. upload reemplaza todo y la deja en borrador y sin corregir. edit es la
 * corrección, conserva si estaba publicada y la marca como corregida. Los segmentos van limpios y en orden
 */
export function saveLessonTranscript(
  cloud: TranscriptEditorCloud,
  lessonId: string,
  part: number,
  cues: readonly TranscriptCue[],
  source: 'upload' | 'edit',
): Promise<TranscriptEditorResult<TranscriptState>> {
  return call(
    cloud,
    'instructor_save_lesson_transcript',
    { p_lesson: lessonId, p_part: part, p_segments: cleanCues(cues), p_source: source },
    (data) => {
      const parsed = StateSchema.safeParse(data);
      return parsed.success ? { ok: true, value: toState(parsed.data) } : null;
    },
  );
}

/** Publica o regresa a borrador. Devuelve si cambió algo */
export function publishLessonTranscript(
  cloud: TranscriptEditorCloud,
  lessonId: string,
  part: number,
  publish: boolean,
): Promise<TranscriptEditorResult<boolean>> {
  return call(
    cloud,
    'instructor_publish_lesson_transcript',
    { p_lesson: lessonId, p_part: part, p_publish: publish },
    (data) => (typeof data === 'boolean' ? { ok: true, value: data } : null),
  );
}

/** Lo que usa la pantalla, sin el cliente de la nube. Las pruebas le inyectan otro */
export interface TranscriptEditorApi {
  get: (lessonId: string, part: number) => Promise<TranscriptEditorResult<EditorTranscript | null>>;
  save: (
    lessonId: string,
    part: number,
    cues: readonly TranscriptCue[],
    source: 'upload' | 'edit',
  ) => Promise<TranscriptEditorResult<TranscriptState>>;
  publish: (
    lessonId: string,
    part: number,
    publish: boolean,
  ) => Promise<TranscriptEditorResult<boolean>>;
}

/** Sin la nube configurada cada llamada regresa network */
export function createTranscriptEditorApi(
  getCloud: () => Promise<TranscriptEditorCloud | null>,
): TranscriptEditorApi {
  const offline = { ok: false as const, reason: 'network' as const };
  return {
    get: async (lessonId, part) => {
      const cloud = await getCloud();
      return cloud ? getLessonTranscript(cloud, lessonId, part) : offline;
    },
    save: async (lessonId, part, cues, source) => {
      const cloud = await getCloud();
      return cloud ? saveLessonTranscript(cloud, lessonId, part, cues, source) : offline;
    },
    publish: async (lessonId, part, publish) => {
      const cloud = await getCloud();
      return cloud ? publishLessonTranscript(cloud, lessonId, part, publish) : offline;
    },
  };
}

export const transcriptEditorApi: TranscriptEditorApi = createTranscriptEditorApi(loadCloud);
