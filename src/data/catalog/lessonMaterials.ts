// Materiales de una clase (C2). La lista de PDF e imágenes sale de lesson_materials, que revisa la sesión, el
// dispositivo activo y el acceso vigente, y no trae la ruta de ningún archivo. Para bajar uno se le pide a la
// función lesson-file, que vuelve a revisar el acceso y contesta una dirección de Storage firmada por 60
// segundos. El navegador nunca conoce la ruta del objeto, y el bucket no tiene políticas de lectura. Nunca se
// arma una dirección a mano
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { readCloudConfig } from '@/data/cloud/client';
import { functionErrorCode } from '@/data/payments/functionError';
import { LessonAssetKindSchema } from '@/data/schemas/catalog';
import { classifySessionError } from './rpcError';

/** Los objetos firmados de Storage viven bajo este prefijo, y el bucket es lesson-files */
export const SIGNED_OBJECT_PREFIX = '/storage/v1/object/sign/lesson-files/';

export type MaterialsFailure = 'no_access' | 'device' | 'unauthorized' | 'failed';

export interface LessonMaterial {
  id: string;
  kind: 'pdf' | 'image';
  part: number;
  title: string;
}

export type LessonMaterialsResult =
  { ok: true; items: LessonMaterial[] } | { ok: false; reason: MaterialsFailure };

const ItemSchema = z.object({
  id: z.uuid(),
  kind: LessonAssetKindSchema.exclude(['video']),
  part: z.int().min(1).max(20),
  title: z.string(),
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

export type DownloadFailure =
  | 'no_access'
  | 'device'
  | 'unauthorized'
  | 'not_configured'
  /** Pasó el tope de peticiones de la función (429) */
  | 'rate_limited'
  | 'failed';

export type DownloadResult = { ok: true; blob: Blob } | { ok: false; reason: DownloadFailure };

const KNOWN: readonly DownloadFailure[] = [
  'no_access',
  'device',
  'unauthorized',
  'not_configured',
  'rate_limited',
];

/** Solo se baja de una dirección https del mismo proyecto de Supabase y de sus objetos firmados */
export function isAllowedFileUrl(raw: string, cloudUrl: string): boolean {
  try {
    const url = new URL(raw);
    return (
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      url.origin === new URL(cloudUrl).origin &&
      url.pathname.startsWith(SIGNED_OBJECT_PREFIX)
    );
  } catch {
    return false;
  }
}

/**
 * Baja un archivo por el id del recurso que dio lesson_materials. Pide la dirección a lesson-file, que revisa el
 * acceso en ese momento, y la baja enseguida, porque vence en 60 segundos. Nunca lanza
 */
export async function downloadLessonFile(
  cloud: SupabaseClient,
  assetId: string,
): Promise<DownloadResult> {
  try {
    const config = readCloudConfig();
    if (!config) return { ok: false, reason: 'not_configured' };
    const reply = await cloud.functions.invoke<unknown>('lesson-file', {
      body: { asset: assetId },
    });
    if (reply.error) {
      const code = await functionErrorCode(reply.error);
      return { ok: false, reason: KNOWN.find((reason) => reason === code) ?? 'failed' };
    }
    const parsed = z.object({ url: z.string() }).safeParse(reply.data);
    if (!parsed.success || !isAllowedFileUrl(parsed.data.url, config.url)) {
      return { ok: false, reason: 'failed' };
    }
    const file = await fetch(parsed.data.url, { credentials: 'omit', cache: 'no-store' });
    if (!file.ok) return { ok: false, reason: 'failed' };
    return { ok: true, blob: await file.blob() };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
