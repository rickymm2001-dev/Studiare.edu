// En qué va el video nuevo de una clase (lesson-video-status, docs/VIDEO.md). El servidor le pregunta a Bunny y, cuando
// el video ya está listo, lo pone en lugar del anterior. Hasta entonces los alumnos siguen viendo el que había. Lo usan
// el panel del instructor y la herramienta del administrador. Nunca llega el id de un video
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { functionErrorCode, functionErrorStatus } from '@/data/payments/functionError';

const PartSchema = z.object({
  /** De cuál subida se habla. No es el id del video */
  job: z.string(),
  part: z.number().int(),
  /** waiting es que el archivo no ha terminado de llegar. review, que su duración no cuadra y espera un sí */
  state: z.enum(['waiting', 'processing', 'review', 'live', 'failed', 'reverted']),
  progress: z.number().nullable(),
  expectedSeconds: z.number().nullable(),
  measuredSeconds: z.number().nullable(),
  /** Hay un video de Bunny anterior al que se ve */
  canRestore: z.boolean(),
  /** Se ve desde Bunny y conserva el de YouTube */
  canYoutube: z.boolean(),
});
const ReplySchema = z.object({ parts: z.array(PartSchema), checked: z.boolean() });

export type VideoSwap = z.infer<typeof PartSchema>;
export type VideoSwapState = VideoSwap['state'];

/**
 * unavailable es que la función todavía no se publica. conflict, que ya no hay nada que hacer con esa parte.
 * previous_gone, que Bunny ya no tiene el video al que se quería regresar. no_duration, que Bunny no dice cuánto dura
 */
export type VideoStatusFailure =
  | 'unavailable'
  | 'forbidden'
  | 'unauthorized'
  | 'not_configured'
  | 'provider'
  | 'conflict'
  | 'previous_gone'
  | 'no_duration'
  | 'rate_limited'
  | 'failed';
export type VideoStatusResult =
  { ok: true; parts: VideoSwap[]; checked: boolean } | { ok: false; reason: VideoStatusFailure };

/**
 * check solo revisa. confirm pone el video aunque su duración no cuadre, o vuelve a poner el que se había regresado.
 * job es la subida que la persona vio. Si ya no es la vigente el servidor contesta conflict y no toca nada.
 * cancel deja la subida pendiente. restore regresa al video de Bunny que había justo antes, y youtube al de YouTube
 */
export type VideoStatusInput =
  | { lessonId: string; action?: 'check' }
  // Quien corta su propia subida todavía no sabe su job. Manda el id que se le firmó, que solo conoce quien sube
  | { lessonId: string; action: 'cancel'; part: number; videoId: string }
  | {
      lessonId: string;
      action: 'confirm' | 'cancel' | 'restore' | 'youtube';
      part: number;
      job: string | null;
    };

const KNOWN: readonly VideoStatusFailure[] = [
  'forbidden',
  'unauthorized',
  'not_configured',
  'provider',
  'conflict',
  'previous_gone',
  'no_duration',
  'rate_limited',
];

export async function lessonVideoStatus(
  cloud: Pick<SupabaseClient, 'functions'>,
  input: VideoStatusInput,
): Promise<VideoStatusResult> {
  try {
    const reply = await cloud.functions.invoke<unknown>('lesson-video-status', {
      body: { ...input, action: input.action ?? 'check' },
    });
    if (reply.error) {
      const code = await functionErrorCode(reply.error);
      const known = KNOWN.find((reason) => reason === code);
      if (known) return { ok: false, reason: known };
      // Una función sin publicar contesta 404 sin nuestro código
      if (code === null && functionErrorStatus(reply.error) === 404) {
        return { ok: false, reason: 'unavailable' };
      }
      return { ok: false, reason: 'failed' };
    }
    const parsed = ReplySchema.safeParse(reply.data);
    return parsed.success ? { ok: true, ...parsed.data } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
