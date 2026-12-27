// Subida directa del video a Bunny desde el navegador del instructor (C1, docs/VIDEO.md). El panel del instructor
// (D1) llama a requestVideoUpload con la clase y la parte, y después a uploadVideoDirect con el archivo. El archivo
// va de su navegador a Bunny con el protocolo TUS y nunca pasa por nuestro servidor. La función
// lesson-video-upload anota la subida y no cambia la clase. El video entra cuando el servidor ve que Bunny terminó con
// él, desde el panel (videoStatus.ts) o solo, con lesson-video-sweep. Sin pantalla aquí.
//
// El cliente TUS es mínimo a propósito, para no sumar una librería a la aplicación. Crea la subida, manda el
// archivo por partes y, si se corta, pregunta cuánto llevaba Bunny y sigue, también en otra visita con la dirección que se
// guardó (uploadMemory.ts). Contra la documentación de Bunny del 22 de diciembre de 2026. Una firma nueva no alarga el plazo
// de una subida, 404 es que ya venció, y 409 y 423 se reintentan. Su funcionamiento contra el servicio
// real no está verificado (docs/VIDEO.md, lista del día 1)
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { BUNNY_UPLOAD_ORIGIN } from '@/config/csp';
import { functionErrorCode, functionErrorStatus } from '@/data/payments/functionError';

const TargetSchema = z.object({
  videoId: z.string(),
  /** De cuál subida se habla. Un servidor de antes no lo manda, y esa subida no se puede seguir después */
  job: z.string().optional(),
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

/**
 * too_large y type son del archivo, con el tope y los tipos del ajuste de la base. cannot_resume es que la subida que se
 * quería seguir ya se cerró o venció, y hay que empezar otra
 */
export type UploadRequestFailure =
  | 'forbidden'
  | 'not_configured'
  | 'unauthorized'
  | 'provider'
  | 'rate_limited'
  | 'too_large'
  | 'type'
  | 'cannot_resume'
  | 'failed';
/**
 * unreachable es que la petición no recibió respuesta, como cuando se cae la red. Si llegó y solo se perdió la respuesta,
 * lo que el servidor anotó no tiene nada subido, así que pedirla otra vez cuando regrese la conexión no corta ninguna
 * subida que valga
 */
export type UploadRequestResult =
  | { ok: true; target: UploadTarget }
  | { ok: false; reason: UploadRequestFailure; unreachable?: true };

const REQUEST_FAILURES: Readonly<Record<string, UploadRequestFailure>> = {
  forbidden: 'forbidden',
  not_configured: 'not_configured',
  unauthorized: 'unauthorized',
  provider: 'provider',
  rate_limited: 'rate_limited',
  too_large: 'too_large',
  type: 'type',
  conflict: 'cannot_resume',
  expired: 'cannot_resume',
};

/**
 * Pide a lesson-video-upload crear el video y firmar la subida, o con resume volver a firmar una que se cortó. Solo quien
 * administra esa clase
 */
export async function requestVideoUpload(
  cloud: SupabaseClient,
  input: {
    lessonId: string;
    part?: number;
    title?: string;
    file: { name: string; size: number };
    /** La subida que se sigue */
    resume?: string;
  },
): Promise<UploadRequestResult> {
  try {
    const part = input.part ?? 1;
    const reply = await cloud.functions.invoke<unknown>('lesson-video-upload', {
      body:
        input.resume === undefined
          ? {
              lessonId: input.lessonId,
              part,
              title: input.title ?? '',
              fileName: input.file.name,
              fileSize: input.file.size,
            }
          : { action: 'resume', lessonId: input.lessonId, part, job: input.resume },
    });
    if (reply.error) {
      const code = await functionErrorCode(reply.error);
      const known = code === null ? undefined : REQUEST_FAILURES[code];
      if (known !== undefined) return { ok: false, reason: known };
      // Una función que todavía no se publica no contesta con nuestro JSON. La puerta de Supabase responde 404 sin el
      // campo error. No es un problema de internet de quien sube, es que la subida no está lista en el servidor
      if (code === null && functionErrorStatus(reply.error) === 404) {
        return { ok: false, reason: 'not_configured' };
      }
      // Sin respuesta, como cuando se cae la red justo al pedirla
      if (code === null && functionErrorStatus(reply.error) === null) {
        return { ok: false, reason: 'failed', unreachable: true };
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
  /** La espera antes de cada reintento. Con los que hay, un corte de minuto y medio no tira la subida */
  retryDelays?: readonly number[];
  /** Sigue esta subida en lugar de crear otra */
  uploadUrl?: string;
  /** Bunny ya creó la subida. Con esa dirección se puede seguir después */
  onCreated?: (uploadUrl: string) => void;
  onProgress?: (sentBytes: number, totalBytes: number) => void;
  /**
   * Se cortó la conexión con Bunny y se vuelve a intentar en waitMs. Sirve para decirlo en pantalla, porque mientras tanto
   * el avance no se mueve. El siguiente onProgress es que ya siguió
   */
  onRetry?: (waitMs: number) => void;
  signal?: AbortSignal;
}

/** gone es que Bunny ya no tiene esa subida, o su plazo venció. Seguir intentando no sirve */
export type UploadOutcome =
  { ok: true } | { ok: false; reason: 'aborted' | 'rejected' | 'network' | 'gone' };

const RETRY_DELAYS: readonly number[] = [0, 3_000, 5_000, 10_000, 20_000, 60_000];
/** Lo que Bunny contesta cuando la firma o la subida ya no valen */
const GONE: readonly number[] = [400, 401, 403, 404, 410];

/** Espera, o deja de esperar en cuanto se cancela */
const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (ms <= 0 || signal?.aborted) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
  });

const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

/** Sube el archivo con TUS a la dirección que firmó el servidor */
export async function uploadVideoDirect(
  target: UploadTarget,
  file: Blob & { name?: string; type: string },
  options: UploadOptions = {},
): Promise<UploadOutcome> {
  const doFetch = options.fetchImpl ?? fetch;
  const chunk = options.chunkBytes ?? UPLOAD_CHUNK_BYTES;
  const delays = options.retryDelays ?? RETRY_DELAYS;
  const retries = options.retries ?? delays.length;
  const signed: Record<string, string> = { ...target.tus.headers };
  const base: Record<string, string> = { ...signed, 'Tus-Resumable': TUS };
  const aborted = () => options.signal?.aborted === true;

  const create = async (): Promise<string | Extract<UploadOutcome, { ok: false }>> => {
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
      const location = created.headers.get('location');
      return location === null
        ? target.tus.endpoint
        : new URL(location, target.tus.endpoint).toString();
    } catch {
      return { ok: false, reason: aborted() ? 'aborted' : 'network' };
    }
  };
  /** Cuánto lleva Bunny. null si no contestó algo que sirva */
  const askOffset = async (url: string): Promise<number | 'gone' | null> => {
    try {
      const head = await doFetch(url, {
        method: 'HEAD',
        headers: base,
        ...(options.signal ? { signal: options.signal } : {}),
      });
      if (GONE.includes(head.status)) return 'gone';
      const header = head.headers.get('upload-offset');
      const known = Number(header);
      return head.ok && header !== null && Number.isSafeInteger(known) && known >= 0 ? known : null;
    } catch {
      return null;
    }
  };

  /** Avisa y espera antes del intento que sigue a la falla número failures */
  const waitToRetry = async (failures: number) => {
    const wait = delays[Math.min(failures, delays.length) - 1] ?? 0;
    options.onRetry?.(wait);
    await pause(wait, options.signal);
  };

  // 1. Crear la subida, o seguir la que ya estaba
  let uploadUrl: string;
  if (options.uploadUrl === undefined) {
    const created = await create();
    if (typeof created !== 'string') return created;
    uploadUrl = created;
  } else uploadUrl = options.uploadUrl;
  // Solo se sigue una dirección del mismo origen que firmó el servidor
  if (new URL(uploadUrl).origin !== BUNNY_UPLOAD_ORIGIN) return { ok: false, reason: 'rejected' };
  if (options.uploadUrl === undefined) options.onCreated?.(uploadUrl);

  // 2. Mandar por partes, y si se corta, preguntar cuánto llevaba Bunny
  let offset = 0;
  let failures = 0;
  // Al seguir una subida no se sabe por dónde iba hasta que Bunny lo dice
  let known = options.uploadUrl === undefined;
  while (!known || offset < file.size) {
    if (aborted()) return { ok: false, reason: 'aborted' };
    if (!known) {
      const answer = await askOffset(uploadUrl);
      if (aborted()) return { ok: false, reason: 'aborted' };
      if (answer === 'gone') return { ok: false, reason: 'gone' };
      // Más de lo que pesa el archivo es que no era el mismo
      if (answer !== null && answer > file.size) return { ok: false, reason: 'gone' };
      if (answer !== null) {
        offset = answer;
        known = true;
        options.onProgress?.(offset, file.size);
        continue;
      }
      failures += 1;
      if (failures > retries) return { ok: false, reason: 'network' };
      await waitToRetry(failures);
      continue;
    }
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
      await waitToRetry(failures);
      known = false;
    }
  }
  return { ok: true };
}
