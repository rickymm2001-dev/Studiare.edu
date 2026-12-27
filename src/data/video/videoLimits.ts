// El tope de tamaño y los tipos de video que se aceptan (docs/VIDEO.md). Son un ajuste de la base, lesson_video_policy, y no
// viven en esta página. Aquí se revisan antes de subir, para no gastar horas de internet en algo que se va a rechazar.
// lesson-video-upload los vuelve a revisar con los mismos números
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

const LimitsSchema = z.object({
  maxBytes: z.number().positive(),
  extensions: z.array(z.string().regex(/^[a-z0-9]{2,5}$/)).min(1),
});
export type VideoLimits = z.infer<typeof LimitsSchema>;

/** null si no se pudieron leer. Entonces no se revisa aquí y decide el servidor */
export async function lessonVideoLimits(
  cloud: Pick<SupabaseClient, 'rpc'>,
): Promise<VideoLimits | null> {
  try {
    const reply = await cloud.rpc('lesson_video_limits');
    if (reply.error) return null;
    const parsed = LimitsSchema.safeParse(reply.data);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Qué tiene de malo un archivo, o null si se puede subir */
export function videoFileProblem(
  file: { name: string; size: number },
  limits: VideoLimits,
): 'type' | 'too_large' | null {
  const extension = /\.([A-Za-z0-9]{1,8})$/.exec(file.name.trim())?.[1]?.toLowerCase() ?? '';
  if (!limits.extensions.includes(extension)) return 'type';
  return file.size > limits.maxBytes ? 'too_large' : null;
}

/** Lo que filtra el selector de archivos */
export const acceptOf = (limits: VideoLimits | null): string =>
  limits === null ? 'video/*' : limits.extensions.map((extension) => `.${extension}`).join(',');

const GB = 1024 ** 3;
const MB = 1024 ** 2;

/** Un tamaño como lo diría una persona, por ejemplo 10 GB o 512 MB. Uno vacío dice 0 MB y no se redondea a 1 */
export function sizeLabel(bytes: number): string {
  if (bytes <= 0) return '0 MB';
  if (bytes >= GB) return `${String(Math.round((bytes / GB) * 10) / 10)} GB`;
  return `${String(Math.max(1, Math.round(bytes / MB)))} MB`;
}

/** Los tipos permitidos en una frase, por ejemplo MP4, MOV y MKV */
export function typesLabel(limits: VideoLimits): string {
  return new Intl.ListFormat('es-MX', { type: 'conjunction' }).format(
    limits.extensions.map((extension) => extension.toUpperCase()),
  );
}
