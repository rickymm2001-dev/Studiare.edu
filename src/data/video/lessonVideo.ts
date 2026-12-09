// Cliente de las funciones del video (C1, docs/VIDEO.md). El navegador le pide a lesson-playback la dirección
// del reproductor y a lesson-progress guarda lo visto. Sin acceso la función no devuelve ni el id del video ni
// una dirección, y aquí solo llega la razón. La dirección que sí llega se revisa contra los dos orígenes que abre
// la política de seguridad antes de ponerla en un marco
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { BUNNY_PLAYER_ORIGIN, YOUTUBE_PLAYER_ORIGIN } from '@/config/csp';
import { functionErrorCode } from '@/data/payments/functionError';

export type PlaybackFailure =
  'no_access' | 'device' | 'no_video' | 'not_configured' | 'unauthorized' | 'failed';

const PartSchema = z.object({
  part: z.number().int(),
  title: z.string(),
  durationSeconds: z.number().nullable(),
});

const PlaybackSchema = z.object({
  mode: z.enum(['bunny', 'youtube']),
  embedUrl: z.string(),
  expiresAt: z.string().nullable(),
  part: z.number().int(),
  parts: z.array(PartSchema),
  durationSeconds: z.number().nullable(),
  watermark: z.object({ email: z.string(), code: z.string() }),
  resumeSeconds: z.number(),
  progressTracking: z.boolean(),
  fallback: z.boolean(),
  staff: z.boolean(),
});

export type Playback = z.infer<typeof PlaybackSchema>;

export type PlaybackResult =
  { ok: true; playback: Playback } | { ok: false; reason: PlaybackFailure };

/** Solo se pone en un marco una dirección https de los dos reproductores que abre la política */
export function isAllowedEmbedUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      (url.origin === BUNNY_PLAYER_ORIGIN || url.origin === YOUTUBE_PLAYER_ORIGIN)
    );
  } catch {
    return false;
  }
}

const FAILURES: readonly PlaybackFailure[] = [
  'no_access',
  'device',
  'no_video',
  'not_configured',
  'unauthorized',
];

export async function fetchPlayback(
  cloud: SupabaseClient,
  lessonId: string,
  part = 1,
): Promise<PlaybackResult> {
  try {
    const reply = await cloud.functions.invoke<unknown>('lesson-playback', {
      body: { lessonId, part },
    });
    if (reply.error) {
      const code = await functionErrorCode(reply.error);
      const known = FAILURES.find((reason) => reason === code);
      return { ok: false, reason: known ?? 'failed' };
    }
    const parsed = PlaybackSchema.safeParse(reply.data);
    if (!parsed.success || !isAllowedEmbedUrl(parsed.data.embedUrl)) {
      return { ok: false, reason: 'failed' };
    }
    return { ok: true, playback: parsed.data };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export interface ProgressInput {
  lessonId: string;
  part: number;
  /** Posición más lejana, en segundos enteros */
  position: number;
  /** Segundos nuevos vistos desde el aviso anterior */
  delta: number;
  duration: number;
}

/** Guarda el progreso. Nunca lanza, y un fallo no interrumpe el video. Devuelve si se guardó */
export async function sendProgress(cloud: SupabaseClient, input: ProgressInput): Promise<boolean> {
  try {
    const reply = await cloud.functions.invoke<unknown>('lesson-progress', {
      body: {
        lessonId: input.lessonId,
        part: input.part,
        position: Math.max(0, Math.floor(input.position)),
        delta: Math.max(0, Math.floor(input.delta)),
        duration: Math.max(0, Math.floor(input.duration)),
      },
    });
    return !reply.error;
  } catch {
    return false;
  }
}
