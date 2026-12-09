// Materiales de una clase (C2). La lista de PDF e imágenes sale de lesson_materials, que revisa la sesión, el
// dispositivo activo y el acceso vigente, y es la única que entrega la ruta. El archivo se baja del bucket
// privado lesson-files con la sesión del alumno, y la política del bucket vuelve a revisar el acceso en cada
// descarga. Nunca se arma una dirección a mano ni se pide una firmada de larga vida
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { LessonAssetKindSchema, StoragePathSchema } from '@/data/schemas/catalog';
import { classifySessionError } from './rpcError';

export const LESSON_FILES_BUCKET = 'lesson-files';

export type MaterialsFailure = 'no_access' | 'device' | 'unauthorized' | 'failed';

export interface LessonMaterial {
  id: string;
  kind: 'pdf' | 'image';
  part: number;
  title: string;
  /** Nombre del objeto en el bucket. Solo se usa para bajar el archivo, no se muestra */
  path: string;
}

export type LessonMaterialsResult =
  { ok: true; items: LessonMaterial[] } | { ok: false; reason: MaterialsFailure };

const ItemSchema = z.object({
  id: z.uuid(),
  kind: LessonAssetKindSchema.exclude(['video']),
  part: z.int().min(1).max(20),
  title: z.string(),
  path: StoragePathSchema,
});
const ReplySchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), items: z.array(ItemSchema) }),
  z.object({ ok: z.literal(false), reason: z.enum(['no_access', 'device']) }),
]);

export async function loadLessonMaterials(
  cloud: SupabaseClient,
  lessonId: string,
): Promise<LessonMaterialsResult> {
  try {
    const reply = await cloud.rpc('lesson_materials', { p_lesson: lessonId });
    if (reply.error) {
      // Aquí 42501 es que no hay sesión (la función contesta el dispositivo con la razón device)
      const failure = classifySessionError(reply.error);
      return { ok: false, reason: failure === 'device' ? 'unauthorized' : failure };
    }
    const parsed = ReplySchema.safeParse(reply.data);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    if (!parsed.data.ok) return { ok: false, reason: parsed.data.reason };
    return { ok: true, items: parsed.data.items };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type DownloadFailure = 'no_access' | 'unauthorized' | 'failed';

export type DownloadResult = { ok: true; blob: Blob } | { ok: false; reason: DownloadFailure };

function downloadFailure(error: unknown): DownloadFailure {
  const status =
    typeof error === 'object' && error !== null
      ? Number(
          (error as { statusCode?: unknown; status?: unknown }).statusCode ??
            (error as { status?: unknown }).status,
        )
      : NaN;
  if (status === 401) return 'unauthorized';
  // Storage contesta objeto no encontrado cuando la política no deja leerlo
  if (status === 400 || status === 403 || status === 404) return 'no_access';
  return 'failed';
}

/** Baja un archivo con la ruta que dio lesson_materials. Nunca lanza */
export async function downloadLessonFile(
  cloud: SupabaseClient,
  path: string,
): Promise<DownloadResult> {
  if (!StoragePathSchema.safeParse(path).success) return { ok: false, reason: 'failed' };
  try {
    const reply = await cloud.storage.from(LESSON_FILES_BUCKET).download(path);
    if (reply.error) return { ok: false, reason: downloadFailure(reply.error) };
    return { ok: true, blob: reply.data };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
