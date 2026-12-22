// Subida directa del video a Bunny desde el navegador del instructor (C1, docs/VIDEO.md). El panel del instructor
// (D1) llama a requestVideoUpload con la clase y la parte, y después a uploadVideoDirect con el archivo. El archivo
// va de su navegador a Bunny con el protocolo TUS y nunca pasa por nuestro servidor. La función
// lesson-video-upload anota la subida y no cambia la clase. El video entra cuando lesson-video-status ve que Bunny
// terminó con él (videoStatus.ts). Sin pantalla aquí.
//
// El cliente TUS es mínimo a propósito, para no sumar una librería a la aplicación. Crea la subida, manda el
// archivo por partes y, si se corta, pregunta cuánto llevaba Bunny y sigue. Su funcionamiento contra el servicio
// real no está verificado (docs/VIDEO.md, lista del día 1)
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { BUNNY_UPLOAD_ORIGIN } from '@/config/csp';
import { functionErrorCode, functionErrorStatus } from '@/data/payments/functionError';

const TargetSchema = z.object({
  videoId: z.string(),
  part: z.number().int(),
  tus: z.object({
    endpoint: z.string(),
    headers: z.object({
      AuthorizationSignature: z.string(),
      AuthorizationExpire: z.string(),
      VideoId: z.string(),
      LibraryId: z.string(),
    }),
  }),
  expiresAt: z.string(),
});

export type UploadTarget = z.infer<typeof TargetSchema>;

export type UploadRequestResult =
  | { ok: true; target: UploadTarget }
  | {
      ok: false;
      reason:
        'forbidden' | 'not_configured' | 'unauthorized' | 'provider' | 'rate_limited' | 'failed';
    };

/** Pide a lesson-video-upload crear el video y firmar la subida. Solo quien administra esa clase */
export async function requestVideoUpload(
  cloud: SupabaseClient,
  input: { lessonId: string; part?: number; title?: string },
): Promise<UploadRequestResult> {
  try {
    const reply = await cloud.functions.invoke<unknown>('lesson-video-upload', {
      body: { lessonId: input.lessonId, part: input.part ?? 1, title: input.title ?? '' },
    });
    if (reply.error) {
      const code = await functionErrorCode(reply.error);
      if (
        code === 'forbidden' ||
        code === 'not_configured' ||
        code === 'unauthorized' ||
        code === 'provider' ||
        code === 'rate_limited'
      ) {
        return { ok: false, reason: code };
      }
      // Una función que todavía no se publica no contesta con nuestro JSON. La puerta de Supabase responde 404 sin el
      // campo error. No es un problema de internet de quien sube, es que la subida no está lista en el servidor
      if (code === null && functionErrorStatus(reply.error) === 404) {
        return { ok: false, reason: 'not_configured' };
      }
      return { ok: false, reason: 'failed' };
    }
    const parsed = TargetSchema.safeParse(reply.data);
    if (!parsed.success || new URL(parsed.data.tus.endpoint).origin !== BUNNY_UPLOAD_ORIGIN) {
      return { ok: false, reason: 'failed' };
    }
    return { ok: true, target: parsed.data };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

const TUS = '1.0.0';
/** Tamaño de cada parte. 8 MB es un buen punto medio entre pocas peticiones y reanudar rápido */
export const UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;

export interface UploadOptions {
  fetchImpl?: typeof fetch;
  chunkBytes?: number;
  /** Cuántas veces se reintenta una parte que falla antes de rendirse */
  retries?: number;
  onProgress?: (sentBytes: number, totalBytes: number) => void;
  signal?: AbortSignal;
}

export type UploadOutcome =
  { ok: true } | { ok: false; reason: 'aborted' | 'rejected' | 'network' };

const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

/** Sube el archivo con TUS a la dirección que firmó el servidor */
export async function uploadVideoDirect(
  target: UploadTarget,
  file: Blob & { name?: string; type: string },
  options: UploadOptions = {},
): Promise<UploadOutcome> {
  const doFetch = options.fetchImpl ?? fetch;
  const chunk = options.chunkBytes ?? UPLOAD_CHUNK_BYTES;
  const retries = options.retries ?? 3;
  const signed: Record<string, string> = { ...target.tus.headers };
  const base: Record<string, string> = { ...signed, 'Tus-Resumable': TUS };
  const aborted = () => options.signal?.aborted === true;

  // 1. Crear la subida
  let location: string | null;
  try {
    const created = await doFetch(target.tus.endpoint, {
      method: 'POST',
      headers: {
        ...base,
        'Upload-Length': String(file.size),
        'Upload-Metadata': `filetype ${base64(file.type || 'video/mp4')},title ${base64(file.name ?? 'video')}`,
      },
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!created.ok) return { ok: false, reason: 'rejected' };
    location = created.headers.get('location');
  } catch {
    return { ok: false, reason: aborted() ? 'aborted' : 'network' };
  }
  const uploadUrl =
    location !== null ? new URL(location, target.tus.endpoint).toString() : target.tus.endpoint;
  // Solo se sigue una dirección del mismo origen que firmó el servidor
  if (new URL(uploadUrl).origin !== BUNNY_UPLOAD_ORIGIN) return { ok: false, reason: 'rejected' };

  // 2. Mandar por partes, y si se corta, preguntar cuánto llevaba Bunny
  let offset = 0;
  let failures = 0;
  while (offset < file.size) {
    if (aborted()) return { ok: false, reason: 'aborted' };
    try {
      const body = file.slice(offset, Math.min(offset + chunk, file.size));
      const sent = await doFetch(uploadUrl, {
        method: 'PATCH',
        headers: {
          ...base,
          'Content-Type': 'application/offset+octet-stream',
          'Upload-Offset': String(offset),
        },
        body,
        ...(options.signal ? { signal: options.signal } : {}),
      });
      if (!sent.ok) throw new Error(`PATCH ${String(sent.status)}`);
      const next = Number(sent.headers.get('upload-offset'));
      offset = Number.isFinite(next) && next > offset ? next : Math.min(offset + chunk, file.size);
      failures = 0;
      options.onProgress?.(offset, file.size);
    } catch {
      if (aborted()) return { ok: false, reason: 'aborted' };
      failures += 1;
      if (failures > retries) return { ok: false, reason: 'network' };
      try {
        const head = await doFetch(uploadUrl, {
          method: 'HEAD',
          headers: base,
          ...(options.signal ? { signal: options.signal } : {}),
        });
        const known = Number(head.headers.get('upload-offset'));
        if (head.ok && Number.isFinite(known) && known >= 0) offset = known;
      } catch {
        // Se vuelve a intentar desde donde iba
      }
    }
  }
  return { ok: true };
}
