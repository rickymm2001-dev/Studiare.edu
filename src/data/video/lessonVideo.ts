// Cliente de las funciones del video (C1, docs/VIDEO.md). El navegador le pide a lesson-playback la dirección
// del reproductor y a lesson-progress guarda lo visto. Sin acceso la función no devuelve ni el id del video ni
// una dirección, y aquí solo llega la razón. La dirección que sí llega se revisa contra los dos orígenes que abre
// la política de seguridad antes de ponerla en un marco
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { BUNNY_PLAYER_ORIGIN, YOUTUBE_PLAYER_ORIGIN } from '@/config/csp';
import { readCloudConfig } from '@/data/cloud/client';
import { functionErrorCode } from '@/data/payments/functionError';

export type PlaybackFailure =
  | 'no_access'
  | 'device'
  | 'no_video'
  /** La cuenta tiene una suspensión vigente. El servidor no entrega nada del video */
  | 'suspended'
  | 'not_configured'
  | 'unauthorized'
  /** Pasó el tope de peticiones de la función (429) */
  | 'rate_limited'
  | 'failed';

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
  'suspended',
  'not_configured',
  'unauthorized',
  'rate_limited',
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
    await rememberToken(cloud);
    if (reply.error) {
      const code = await functionErrorCode(reply.error);
      const known = FAILURES.find((reason) => reason === code);
      return { ok: false, reason: known ?? 'failed' };
    }
    const parsed = PlaybackSchema.safeParse(reply.data);
    if (!parsed.success || !isAllowedEmbedUrl(parsed.data.embedUrl)) {
      return { ok: false, reason: 'failed' };
    }
    // Una entrega nueva es un comienzo nuevo. Si antes el servidor rechazó los avisos de esta parte, se vuelve a probar
    refusedParts.delete(partKey(lessonId, parsed.data.part));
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
  /** El último aviso al cerrar la pestaña. Sale con fetch keepalive, que el navegador termina aunque la página se cierre */
  keepalive?: boolean;
}

/**
 * El token de la sesión, guardado de la última vez que se pidió algo. Al cerrar la pestaña no hay tiempo de
 * preguntarle a la sesión, así que el aviso final usa este
 */
let lastToken: string | null = null;

async function rememberToken(cloud: SupabaseClient): Promise<void> {
  try {
    const { data } = await cloud.auth.getSession();
    lastToken = data.session?.access_token ?? null;
  } catch {
    // Sin token guardado, el aviso final se pierde y el siguiente aviso normal lo corrige
  }
}

/**
 * Partes cuyos avisos el servidor rechazó con una razón que no cambia sola. no_video es una base que todavía no
 * cuenta esa parte (por ejemplo, una clase de YouTube antes de la migración 20270121000009). no_access y device son
 * un acceso vencido o un dispositivo desplazado. Seguir avisando solo llenaría la consola de errores, así que se
 * deja de avisar de esa parte hasta la siguiente entrega de lesson-playback
 */
const refusedParts = new Map<string, FinalRefusal>();
const partKey = (lessonId: string, part: number) => `${lessonId}|${String(part)}`;
const FINAL_REFUSALS = ['no_video', 'no_access', 'device'] as const;
type FinalRefusal = (typeof FINAL_REFUSALS)[number];

/** Por qué el servidor ya no deja seguir una clase que estaba abierta. El reproductor la detiene y lo dice */
export type PlaybackStop = 'no_access' | 'device';
/** true es que se guardó y false que no. Una razón es que además hay que detener la clase */
export type ProgressOutcome = boolean | PlaybackStop;

/** no_video solo quiere decir que esa parte no se cuenta. El video se sigue viendo */
const outcomeOf = (refusal: FinalRefusal): ProgressOutcome =>
  refusal === 'no_video' ? false : refusal;

const progressBody = (input: ProgressInput) => ({
  lessonId: input.lessonId,
  part: input.part,
  position: Math.max(0, Math.floor(input.position)),
  delta: Math.max(0, Math.floor(input.delta)),
  duration: Math.max(0, Math.floor(input.duration)),
});

/**
 * Guarda el progreso. Nunca lanza, y un fallo pasajero no interrumpe el video. Devuelve si se guardó, o la razón
 * cuando el servidor dice que esta cuenta o este dispositivo ya no pueden ver la clase
 */
export async function sendProgress(
  cloud: SupabaseClient,
  input: ProgressInput,
): Promise<ProgressOutcome> {
  const key = partKey(input.lessonId, input.part);
  const refused = refusedParts.get(key);
  if (refused !== undefined) return outcomeOf(refused);
  try {
    if (input.keepalive === true) {
      const config = readCloudConfig();
      if (!config || lastToken === null) return false;
      const reply = await fetch(`${config.url}/functions/v1/lesson-progress`, {
        method: 'POST',
        keepalive: true,
        headers: {
          apikey: config.publicKey,
          authorization: `Bearer ${lastToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(progressBody(input)),
      });
      return reply.ok;
    }
    const reply = await cloud.functions.invoke<unknown>('lesson-progress', {
      body: progressBody(input),
    });
    void rememberToken(cloud);
    if (reply.error) {
      const code = await functionErrorCode(reply.error);
      const refusal = FINAL_REFUSALS.find((reason) => reason === code);
      if (refusal === undefined) return false;
      refusedParts.set(key, refusal);
      return outcomeOf(refusal);
    }
    return true;
  } catch {
    return false;
  }
}
